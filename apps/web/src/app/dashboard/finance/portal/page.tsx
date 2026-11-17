'use client';

import React, { useState, useEffect, useMemo, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/auth-context';
import { apiFetch } from '@/lib/api-client';
import {
  Wallet,
  CreditCard,
  Receipt,
  ArrowRight,
  RefreshCw,
  Search,
  Filter,
  CheckCircle2,
  AlertCircle,
  Clock,
  Sparkles,
  Users,
  ChevronRight,
  ShieldCheck,
  Eye,
  DollarSign,
  Download,
  Printer,
  X,
  Building,
  GraduationCap,
  Calendar,
  Layers,
  Bell,
  Mail,
  MessageSquare,
  Send,
  CheckCheck,
  AlertTriangle,
  Sliders,
} from 'lucide-react';

interface WardSummary {
  studentId: string;
  studentNumber: string;
  firstName: string;
  lastName: string;
  photoUrl?: string | null;
  relationship: string;
  isPrimary: boolean;
  currentClass: string;
  totalInvoiced: number;
  totalPaid: number;
  outstandingBalance: number;
  unpaidInvoicesCount: number;
}

interface InvoiceItem {
  id: string;
  name: string;
  category: string;
  quantity: number;
  unitAmount: number;
  totalAmount: number;
}

interface InvoicePayment {
  paymentId: string;
  paymentNumber: string;
  allocatedAmount: number;
  channel: string;
  paymentDate: string;
}

interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  studentId: string;
  studentName: string;
  studentNumber: string;
  totalAmount: number;
  paidAmount: number;
  balanceRemaining: number;
  status: 'ISSUED' | 'PARTIALLY_PAID' | 'PAID' | 'OVERDUE' | 'VOIDED';
  dueDate: string;
  createdAt: string;
  items?: InvoiceItem[];
  payments?: InvoicePayment[];
}

interface WalletTransaction {
  id: string;
  transactionNumber: string;
  type: string;
  direction: 'CREDIT' | 'DEBIT';
  status: string;
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  channel: string;
  reference?: string | null;
  notes?: string | null;
  createdAt: string;
}

interface ReceiptRecord {
  id: string;
  receiptNumber: string;
  receiptDate: string;
  totalAmount: number;
  currency: string;
  payerName: string;
  notes?: string | null;
  paymentChannel: string;
  paymentNumber: string;
  studentName: string;
  studentNumber: string;
  invoiceNumber?: string | null;
}

interface NotificationRecord {
  id: string;
  eventType: string;
  category: string;
  channel: 'EMAIL' | 'WHATSAPP' | 'SMS';
  recipient: string;
  subject?: string | null;
  body: string;
  status: 'PENDING' | 'PROCESSING' | 'SENT' | 'DELIVERED' | 'FAILED' | 'RETRYING';
  providerMessageId?: string | null;
  failureReason?: string | null;
  deliveredAt?: string | null;
  createdAt: string;
}

interface GuardianPreferences {
  emailEnabled: boolean;
  whatsappEnabled: boolean;
  smsEnabled: boolean;
  preferredEmail?: string | null;
  preferredPhone?: string | null;
  notifyPaymentSuccess: boolean;
  notifyWalletActivity: boolean;
  notifyInvoiceReminders: boolean;
  notifyMarketing: boolean;
}

function GuardianFinancePortalContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, activeWorkspace, workspaces, isLoading: authLoading, isAuthenticated } = useAuth();

  // Active School ID
  const schoolId =
    activeWorkspace?.schoolId ||
    user?.schoolId ||
    (workspaces?.find((w: any) => w.type === 'TENANT') as any)?.schools?.[0]?.schoolId ||
    (workspaces?.[0] as any)?.schoolId ||
    '';

  // State
  const [selectedWardId, setSelectedWardId] = useState<string>('ALL');
  const [activeTab, setActiveTab] = useState<'invoices' | 'wallet' | 'receipts' | 'notifications'>('invoices');
  const [invoiceStatusFilter, setInvoiceStatusFilter] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  // Data
  const [overview, setOverview] = useState<any>(null);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [walletTransactions, setWalletTransactions] = useState<WalletTransaction[]>([]);
  const [receipts, setReceipts] = useState<ReceiptRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [notificationStatusFilter, setNotificationStatusFilter] = useState<string>('ALL');
  const [preferences, setPreferences] = useState<GuardianPreferences | null>(null);
  const [prefForm, setPrefForm] = useState<GuardianPreferences>({
    emailEnabled: true,
    whatsappEnabled: true,
    smsEnabled: false,
    preferredEmail: '',
    preferredPhone: '',
    notifyPaymentSuccess: true,
    notifyWalletActivity: true,
    notifyInvoiceReminders: true,
    notifyMarketing: false,
  });

  // Modals
  const [selectedInvoiceForDetail, setSelectedInvoiceForDetail] = useState<InvoiceRecord | null>(null);
  const [selectedInvoiceForWalletPay, setSelectedInvoiceForWalletPay] = useState<InvoiceRecord | null>(null);
  const [selectedInvoiceForOnlinePay, setSelectedInvoiceForOnlinePay] = useState<InvoiceRecord | null>(null);
  const [selectedReceiptForView, setSelectedReceiptForView] = useState<any | null>(null);
  const [showTopUpModal, setShowTopUpModal] = useState(false);
  const [showPreferencesModal, setShowPreferencesModal] = useState(false);
  const [selectedNotificationForDetail, setSelectedNotificationForDetail] = useState<NotificationRecord | null>(null);
  const [isSavingPreferences, setIsSavingPreferences] = useState(false);

  // Form states
  const [spendAmount, setSpendAmount] = useState<number>(0);
  const [isSubmittingSpend, setIsSubmittingSpend] = useState(false);

  const [topUpAmount, setTopUpAmount] = useState<number>(20000);
  const [topUpProvider, setTopUpProvider] = useState<'PAYSTACK' | 'MONNIFY'>('PAYSTACK');
  const [topUpChannel, setTopUpChannel] = useState<'CARD' | 'BANK_TRANSFER'>('CARD');
  const [isSubmittingTopUp, setIsSubmittingTopUp] = useState(false);
  const [topUpResult, setTopUpResult] = useState<any | null>(null);

  const [onlinePayProvider, setOnlinePayProvider] = useState<'PAYSTACK' | 'MONNIFY'>('PAYSTACK');
  const [onlinePayAmount, setOnlinePayAmount] = useState<number>(0);
  const [isSubmittingOnlinePay, setIsSubmittingOnlinePay] = useState(false);

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setToastMessage({ text, type });
    setTimeout(() => setToastMessage(null), 5000);
  };

  // 1. Fetch Overview & Initial Data
  const loadPortalData = useCallback(async () => {
    if (!schoolId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<any>(`api/v1/finance/guardian/overview?schoolId=${schoolId}`);
      if (res.data) {
        setOverview(res.data);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load guardian financial records.');
    } finally {
      setLoading(false);
    }
  }, [schoolId]);

  // 2. Fetch Invoices
  const loadInvoices = useCallback(async () => {
    if (!schoolId) return;
    try {
      let url = `api/v1/finance/guardian/invoices?schoolId=${schoolId}&limit=50`;
      if (selectedWardId !== 'ALL') {
        url += `&studentId=${selectedWardId}`;
      }
      if (invoiceStatusFilter !== 'ALL') {
        url += `&status=${invoiceStatusFilter}`;
      }
      const res = await apiFetch<any>(url);
      if (res.data) {
        setInvoices(res.data);
      }
    } catch (err: any) {
      console.error('Failed to load invoices:', err);
    }
  }, [schoolId, selectedWardId, invoiceStatusFilter]);

  // 3. Fetch Wallet Transactions
  const loadWalletTransactions = useCallback(async () => {
    if (!schoolId) return;
    try {
      const res = await apiFetch<any>(`api/v1/finance/guardian/wallet/transactions?schoolId=${schoolId}&limit=50`);
      if (res.data) {
        setWalletTransactions(res.data);
      }
    } catch (err: any) {
      console.error('Failed to load wallet transactions:', err);
    }
  }, [schoolId]);

  // 4. Fetch Receipts
  const loadReceipts = useCallback(async () => {
    if (!schoolId) return;
    try {
      let url = `api/v1/finance/guardian/receipts?schoolId=${schoolId}&limit=50`;
      if (selectedWardId !== 'ALL') {
        url += `&studentId=${selectedWardId}`;
      }
      const res = await apiFetch<any>(url);
      if (res.data) {
        setReceipts(res.data);
      }
    } catch (err: any) {
      console.error('Failed to load receipts:', err);
    }
  }, [schoolId, selectedWardId]);

  // 5. Fetch Notifications
  const loadNotifications = useCallback(async () => {
    if (!schoolId) return;
    try {
      let url = `api/v1/finance/guardian/notifications?schoolId=${schoolId}&limit=50`;
      if (notificationStatusFilter !== 'ALL') {
        url += `&status=${notificationStatusFilter}`;
      }
      const res = await apiFetch<any>(url);
      if (res?.data) {
        setNotifications(res.data);
      }
    } catch (err: any) {
      console.error('Failed to load notifications:', err);
    }
  }, [schoolId, notificationStatusFilter]);

  // 6. Fetch Preferences
  const loadPreferences = useCallback(async () => {
    if (!schoolId) return;
    try {
      const res = await apiFetch<any>(`api/v1/finance/guardian/notification-preferences?schoolId=${schoolId}`);
      if (res?.data) {
        setPreferences(res.data);
        setPrefForm({
          emailEnabled: res.data.emailEnabled ?? true,
          whatsappEnabled: res.data.whatsappEnabled ?? true,
          smsEnabled: res.data.smsEnabled ?? false,
          preferredEmail: res.data.preferredEmail || '',
          preferredPhone: res.data.preferredPhone || '',
          notifyPaymentSuccess: res.data.notifyPaymentSuccess ?? true,
          notifyWalletActivity: res.data.notifyWalletActivity ?? true,
          notifyInvoiceReminders: res.data.notifyInvoiceReminders ?? true,
          notifyMarketing: false,
        });
      }
    } catch (err: any) {
      console.error('Failed to load notification preferences:', err);
    }
  }, [schoolId]);

  // Save Preferences Handler
  const handleSavePreferences = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!schoolId) return;
    setIsSavingPreferences(true);
    try {
      const res = await apiFetch<any>(`api/v1/finance/guardian/notification-preferences`, {
        method: 'PUT',
        body: JSON.stringify({
          schoolId,
          ...prefForm,
        }),
      });
      if (res?.data) {
        setPreferences(res.data);
        showToast('Communication preferences saved successfully!', 'success');
        setShowPreferencesModal(false);
      }
    } catch (err: any) {
      showToast(err.message || 'Failed to save preferences', 'error');
    } finally {
      setIsSavingPreferences(false);
    }
  };

  useEffect(() => {
    loadPortalData();
    loadNotifications();
  }, [loadPortalData, loadNotifications]);

  useEffect(() => {
    if (activeTab === 'invoices') {
      loadInvoices();
    } else if (activeTab === 'wallet') {
      loadWalletTransactions();
    } else if (activeTab === 'receipts') {
      loadReceipts();
    } else if (activeTab === 'notifications') {
      loadNotifications();
    }
  }, [activeTab, loadInvoices, loadWalletTransactions, loadReceipts, loadNotifications]);

  // Check URL parameters for return from gateway callback & tab shortcuts
  useEffect(() => {
    const tabParam = searchParams?.get('tab');
    if (tabParam === 'notifications') {
      setActiveTab('notifications');
      loadNotifications();
    } else if (tabParam === 'wallet') {
      setActiveTab('wallet');
    } else if (tabParam === 'receipts') {
      setActiveTab('receipts');
    }

    const prefParam = searchParams?.get('preferences');
    if (prefParam === 'true') {
      loadPreferences();
      setShowPreferencesModal(true);
    }

    const ref = searchParams?.get('reference');
    const isTopUp = searchParams?.get('topUp');
    if (ref && schoolId) {
      // Auto-verify payment
      apiFetch(`api/v1/finance/guardian/verify-payment/${ref}?schoolId=${schoolId}`, {
        method: 'POST',
      })
        .then((res: any) => {
          showToast(`Transaction ${ref} confirmed successfully!`, 'success');
          loadPortalData();
          if (isTopUp) {
            setActiveTab('wallet');
            loadWalletTransactions();
          } else {
            setActiveTab('invoices');
            loadInvoices();
          }
        })
        .catch((err) => {
          console.error('Verification error:', err);
        });
    }
  }, [searchParams, schoolId, loadPortalData, loadWalletTransactions, loadInvoices, loadNotifications, loadPreferences]);

  // Wallet Spend Handler
  const handleSpendWallet = async () => {
    if (!selectedInvoiceForWalletPay) return;
    if (spendAmount <= 0) {
      showToast('Please enter an amount greater than zero.', 'error');
      return;
    }
    setIsSubmittingSpend(true);
    try {
      const idempotencyKey = `spend-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const res = await apiFetch<any>('api/v1/finance/guardian/wallet/spend', {
        method: 'POST',
        body: JSON.stringify({
          schoolId,
          invoiceId: selectedInvoiceForWalletPay.id,
          amount: spendAmount,
          idempotencyKey,
        }),
      });

      if (res.data?.success) {
        showToast(
          `Successfully paid ₦${spendAmount.toLocaleString()} towards invoice ${selectedInvoiceForWalletPay.invoiceNumber}!`,
          'success'
        );
        setSelectedInvoiceForWalletPay(null);
        loadPortalData();
        loadInvoices();
      }
    } catch (err: any) {
      showToast(err.message || 'Payment settlement failed.', 'error');
    } finally {
      setIsSubmittingSpend(false);
    }
  };

  // Top Up Live Calculations (Fee Breakdown)
  const topUpCalculations = useMemo(() => {
    const net = Number(topUpAmount) || 0;
    if (net <= 0) return { gross: 0, fee: 0, net: 0 };

    if (topUpProvider === 'PAYSTACK') {
      // 1.5% + ₦100 (waived < ₦2,500), cap ₦2,000
      const rate = 0.015;
      const flat = net >= 2500 ? 100 : 0;
      const uncappedGross = (net + flat) / (1 - rate);
      const fee = uncappedGross - net;
      const cappedFee = Math.min(fee, 2000);
      const gross = Math.round((net + cappedFee) * 100) / 100;
      return { gross, fee: Math.round(cappedFee * 100) / 100, net };
    } else {
      // Monnify standard: 1.5% card (VAT exclusive), capped at ₦2,000
      const rate = 0.015;
      const vatRate = 0.075;
      const effectiveRate = rate * (1 + vatRate);
      const uncappedGross = net / (1 - effectiveRate);
      const totalFee = uncappedGross - net;
      const gross = Math.round((net + totalFee) * 100) / 100;
      return { gross, fee: Math.round(totalFee * 100) / 100, net };
    }
  }, [topUpAmount, topUpProvider]);

  // Online Pay Live Calculations
  const onlinePayCalculations = useMemo(() => {
    const net = Number(onlinePayAmount) || 0;
    if (net <= 0) return { gross: 0, fee: 0, net: 0 };

    if (onlinePayProvider === 'PAYSTACK') {
      const rate = 0.015;
      const flat = net >= 2500 ? 100 : 0;
      const uncappedGross = (net + flat) / (1 - rate);
      const fee = uncappedGross - net;
      const cappedFee = Math.min(fee, 2000);
      const gross = Math.round((net + cappedFee) * 100) / 100;
      return { gross, fee: Math.round(cappedFee * 100) / 100, net };
    } else {
      const rate = 0.015;
      const vatRate = 0.075;
      const effectiveRate = rate * (1 + vatRate);
      const uncappedGross = net / (1 - effectiveRate);
      const totalFee = uncappedGross - net;
      const gross = Math.round((net + totalFee) * 100) / 100;
      return { gross, fee: Math.round(totalFee * 100) / 100, net };
    }
  }, [onlinePayAmount, onlinePayProvider]);

  // Top Up Submit Handler
  const handleInitializeTopUp = async () => {
    if (topUpAmount <= 0) {
      showToast('Please enter an amount greater than zero.', 'error');
      return;
    }
    setIsSubmittingTopUp(true);
    try {
      const res = await apiFetch<any>('api/v1/finance/guardian/wallet/top-up', {
        method: 'POST',
        body: JSON.stringify({
          schoolId,
          amount: topUpAmount,
          provider: topUpProvider,
          channel: topUpChannel,
        }),
      });

      if (res.data) {
        setTopUpResult(res.data);
      }
    } catch (err: any) {
      showToast(err.message || 'Top-up initialization failed.', 'error');
    } finally {
      setIsSubmittingTopUp(false);
    }
  };

  // Top Up Simulate Sandbox Instant Settlement
  const handleSimulateTopUpSettlement = async (reference: string) => {
    try {
      const res = await apiFetch<any>(`api/v1/finance/guardian/verify-payment/${reference}?schoolId=${schoolId}`, {
        method: 'POST',
      });
      if (res.data?.status === 'SUCCESS') {
        showToast(`Wallet funded with ₦${topUpAmount.toLocaleString()}!`, 'success');
        setShowTopUpModal(false);
        setTopUpResult(null);
        loadPortalData();
        loadWalletTransactions();
      }
    } catch (err: any) {
      showToast(err.message || 'Verification failed.', 'error');
    }
  };

  // Online Invoice Payment Submit Handler
  const handleInitializeOnlinePay = async () => {
    if (!selectedInvoiceForOnlinePay) return;
    if (onlinePayAmount <= 0) {
      showToast('Please enter a valid payment amount.', 'error');
      return;
    }
    setIsSubmittingOnlinePay(true);
    try {
      const res = await apiFetch<any>('api/v1/finance/guardian/invoices/pay-online', {
        method: 'POST',
        body: JSON.stringify({
          schoolId,
          invoiceId: selectedInvoiceForOnlinePay.id,
          amount: onlinePayAmount,
          provider: onlinePayProvider,
        }),
      });

      if (res.data) {
        // Direct sandbox verification simulation
        await apiFetch(`api/v1/finance/guardian/verify-payment/${res.data.reference}?schoolId=${schoolId}`, {
          method: 'POST',
        });
        showToast(`Payment of ₦${onlinePayAmount.toLocaleString()} settled successfully!`, 'success');
        setSelectedInvoiceForOnlinePay(null);
        loadPortalData();
        loadInvoices();
      }
    } catch (err: any) {
      showToast(err.message || 'Payment initialization failed.', 'error');
    } finally {
      setIsSubmittingOnlinePay(false);
    }
  };

  // Format currency helper
  const fmt = (val: number | string | undefined) => {
    const n = Number(val) || 0;
    return `₦${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const downloadPdf = async (endpoint: string, filename: string) => {
    try {
      const token = localStorage.getItem('schoolos_token') || sessionStorage.getItem('schoolos_token');
      const res = await fetch(`http://localhost:3005${endpoint.startsWith('/') ? endpoint : '/' + endpoint}`, {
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
      showToast('PDF Download Error: ' + err.message, 'error');
    }
  };

  const walletBalance = overview?.familyWallet?.balance ?? 0;

  return (
    <div style={{ padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1.75rem', minHeight: '100vh' }}>
      {/* Toast Notification */}
      {toastMessage && (
        <div
          style={{
            position: 'fixed',
            top: '24px',
            right: '24px',
            zIndex: 9999,
            padding: '1rem 1.5rem',
            borderRadius: '10px',
            background: toastMessage.type === 'success' ? '#039771' : '#E11D48',
            color: '#FFFFFF',
            fontWeight: 600,
            boxShadow: '0 10px 30px rgba(0,0,0,0.3)',
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
          }}
        >
          {toastMessage.type === 'success' ? <CheckCircle2 size={20} /> : <AlertCircle size={20} />}
          <span>{toastMessage.text}</span>
        </div>
      )}

      {/* Top Banner / Breadcrumb */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.35rem' }}>
            <Link
              href="/dashboard"
              style={{ color: 'var(--text-secondary)', textDecoration: 'none', fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: '4px' }}
            >
              Dashboard
            </Link>
            <ChevronRight size={14} color="var(--text-secondary)" />
            <span style={{ color: 'var(--gold-glow)', fontSize: '0.9rem', fontWeight: 600 }}>Parent Self-Service</span>
          </div>
          <h1 style={{ fontSize: '1.85rem', fontWeight: 800, color: 'var(--text-primary)', letterSpacing: '-0.02em', margin: 0 }}>
            Family Fees & Wallet Hub
          </h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem', marginTop: '0.25rem' }}>
            Consolidated invoices, family wallet deposits, online gateway settlements & official receipts for your wards.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
          <button
            onClick={() => {
              loadPortalData();
              if (activeTab === 'invoices') loadInvoices();
              if (activeTab === 'wallet') loadWalletTransactions();
              if (activeTab === 'receipts') loadReceipts();
              if (activeTab === 'notifications') loadNotifications();
            }}
            disabled={loading}
            className="btn-secondary"
            style={{
              padding: '0.6rem 1rem',
              borderRadius: '8px',
              border: '1px solid rgba(255,255,255,0.15)',
              background: 'rgba(255,255,255,0.05)',
              color: 'var(--text-primary)',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              cursor: 'pointer',
              fontWeight: 600,
              fontSize: '0.85rem',
            }}
          >
            <RefreshCw size={15} className={loading ? 'spin' : ''} />
            Refresh
          </button>

          <button
            onClick={() => {
              loadPreferences();
              setShowPreferencesModal(true);
            }}
            id="btn-open-alert-preferences"
            className="btn-secondary"
            style={{
              padding: '0.6rem 1rem',
              borderRadius: '8px',
              border: '1px solid rgba(210, 173, 54, 0.35)',
              background: 'rgba(210, 173, 54, 0.1)',
              color: 'var(--gold-glow)',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              cursor: 'pointer',
              fontWeight: 600,
              fontSize: '0.85rem',
            }}
          >
            <Bell size={15} />
            Alert Preferences
          </button>

          <button
            onClick={() => {
              downloadPdf(`api/v1/finance/guardian/statement/pdf?schoolId=${schoolId}`, `family-statement-${schoolId}.pdf`);
            }}
            id="btn-download-family-statement"
            className="btn-secondary"
            style={{
              padding: '0.6rem 1rem',
              borderRadius: '8px',
              border: '1px solid rgba(94, 234, 212, 0.35)',
              background: 'rgba(94, 234, 212, 0.1)',
              color: '#5EEAD4',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              cursor: 'pointer',
              fontWeight: 600,
              fontSize: '0.85rem',
            }}
          >
            <Download size={15} />
            Download Statement (PDF)
          </button>

          <button
            onClick={() => {
              setShowTopUpModal(true);
              setTopUpResult(null);
            }}
            className="btn-primary"
            style={{
              padding: '0.6rem 1.25rem',
              borderRadius: '8px',
              background: 'linear-gradient(135deg, #039771 0%, #027A5B 100%)',
              color: '#FFFFFF',
              border: 'none',
              fontWeight: 700,
              fontSize: '0.88rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              cursor: 'pointer',
              boxShadow: '0 4px 15px rgba(3, 151, 113, 0.3)',
            }}
          >
            <Wallet size={16} />
            Top Up Family Wallet
          </button>
        </div>
      </div>

      {/* Multi-Ward Switcher Bar */}
      {overview?.wards && overview.wards.length > 0 && (
        <div
          style={{
            background: 'rgba(15, 39, 68, 0.65)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            borderRadius: '12px',
            padding: '0.75rem 1rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.85rem',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginRight: '0.5rem' }}>
            <Users size={18} color="var(--gold-glow)" />
            <span style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-secondary)' }}>VIEW WARD:</span>
          </div>

          <button
            onClick={() => setSelectedWardId('ALL')}
            style={{
              padding: '0.45rem 1rem',
              borderRadius: '8px',
              fontSize: '0.85rem',
              fontWeight: 700,
              cursor: 'pointer',
              border: selectedWardId === 'ALL' ? '1px solid #D2AD36' : '1px solid transparent',
              background: selectedWardId === 'ALL' ? 'rgba(210, 173, 54, 0.2)' : 'rgba(255, 255, 255, 0.05)',
              color: selectedWardId === 'ALL' ? '#F6E05E' : 'var(--text-secondary)',
              transition: 'all 0.2s',
            }}
          >
            All Wards ({overview.wards.length})
          </button>

          {overview.wards.map((ward: WardSummary) => {
            const isSelected = selectedWardId === ward.studentId;
            return (
              <button
                key={ward.studentId}
                onClick={() => setSelectedWardId(ward.studentId)}
                style={{
                  padding: '0.45rem 1rem',
                  borderRadius: '8px',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  border: isSelected ? '1px solid #039771' : '1px solid transparent',
                  background: isSelected ? 'rgba(3, 151, 113, 0.25)' : 'rgba(255, 255, 255, 0.05)',
                  color: isSelected ? '#5EEAD4' : 'var(--text-secondary)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  transition: 'all 0.2s',
                }}
              >
                <span>{ward.firstName} {ward.lastName}</span>
                <span
                  style={{
                    fontSize: '0.72rem',
                    padding: '2px 6px',
                    borderRadius: '4px',
                    background: ward.outstandingBalance > 0 ? 'rgba(225, 29, 72, 0.25)' : 'rgba(3, 151, 113, 0.3)',
                    color: ward.outstandingBalance > 0 ? '#FDA4AF' : '#A7F3D0',
                    fontWeight: 700,
                  }}
                >
                  {ward.outstandingBalance > 0 ? fmt(ward.outstandingBalance) : 'Fully Paid'}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Consolidated Metrics Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1.25rem' }}>
        {/* Card 1: Family Wallet Balance */}
        <div
          style={{
            background: 'linear-gradient(135deg, rgba(3, 151, 113, 0.25) 0%, rgba(10, 25, 46, 0.85) 100%)',
            border: '1px solid rgba(3, 151, 113, 0.5)',
            borderRadius: '12px',
            padding: '1.35rem',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#A7F3D0' }}>Family Wallet Balance</span>
            <div style={{ padding: '6px', borderRadius: '8px', background: 'rgba(3, 151, 113, 0.3)' }}>
              <Wallet size={18} color="#5EEAD4" />
            </div>
          </div>
          <div style={{ marginTop: '0.75rem' }}>
            <h2 style={{ fontSize: '1.85rem', fontWeight: 800, color: '#FFFFFF', margin: 0 }}>
              {fmt(walletBalance)}
            </h2>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.35rem' }}>
              <span style={{ fontSize: '0.75rem', color: '#A7F3D0' }}>
                Wallet #{overview?.familyWallet?.walletNumber || 'WAL-...'}
              </span>
              <span style={{ fontSize: '0.7rem', padding: '2px 6px', borderRadius: '4px', background: 'rgba(3, 151, 113, 0.4)', color: '#FFFFFF', fontWeight: 700 }}>
                {overview?.familyWallet?.status || 'ACTIVE'}
              </span>
            </div>
          </div>
        </div>

        {/* Card 2: Total Outstanding Balance */}
        <div
          style={{
            background: 'linear-gradient(135deg, rgba(225, 29, 72, 0.2) 0%, rgba(10, 25, 46, 0.85) 100%)',
            border: '1px solid rgba(225, 29, 72, 0.4)',
            borderRadius: '12px',
            padding: '1.35rem',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#FDA4AF' }}>Total Outstanding Due</span>
            <div style={{ padding: '6px', borderRadius: '8px', background: 'rgba(225, 29, 72, 0.3)' }}>
              <Clock size={18} color="#FDA4AF" />
            </div>
          </div>
          <div style={{ marginTop: '0.75rem' }}>
            <h2 style={{ fontSize: '1.85rem', fontWeight: 800, color: '#FFFFFF', margin: 0 }}>
              {fmt(overview?.consolidatedMetrics?.totalOutstanding)}
            </h2>
            <p style={{ fontSize: '0.75rem', color: '#FDA4AF', marginTop: '0.35rem', margin: 0 }}>
              Across {overview?.consolidatedMetrics?.unpaidInvoicesCount || 0} unpaid or partial invoices
            </p>
          </div>
        </div>

        {/* Card 3: Total Invoiced */}
        <div
          style={{
            background: 'linear-gradient(135deg, rgba(15, 39, 68, 0.7) 0%, rgba(10, 25, 46, 0.85) 100%)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            borderRadius: '12px',
            padding: '1.35rem',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Total Invoiced Obligations</span>
            <div style={{ padding: '6px', borderRadius: '8px', background: 'rgba(255, 255, 255, 0.1)' }}>
              <Layers size={18} color="var(--gold-glow)" />
            </div>
          </div>
          <div style={{ marginTop: '0.75rem' }}>
            <h2 style={{ fontSize: '1.85rem', fontWeight: 800, color: '#FFFFFF', margin: 0 }}>
              {fmt(overview?.consolidatedMetrics?.totalInvoiced)}
            </h2>
            <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '0.35rem', margin: 0 }}>
              All billed levies and academic fees
            </p>
          </div>
        </div>

        {/* Card 4: Total Settled / Paid */}
        <div
          style={{
            background: 'linear-gradient(135deg, rgba(15, 39, 68, 0.7) 0%, rgba(10, 25, 46, 0.85) 100%)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            borderRadius: '12px',
            padding: '1.35rem',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Total Amount Paid</span>
            <div style={{ padding: '6px', borderRadius: '8px', background: 'rgba(3, 151, 113, 0.2)' }}>
              <CheckCircle2 size={18} color="#5EEAD4" />
            </div>
          </div>
          <div style={{ marginTop: '0.75rem' }}>
            <h2 style={{ fontSize: '1.85rem', fontWeight: 800, color: '#FFFFFF', margin: 0 }}>
              {fmt(overview?.consolidatedMetrics?.totalPaid)}
            </h2>
            <p style={{ fontSize: '0.75rem', color: '#5EEAD4', marginTop: '0.35rem', margin: 0 }}>
              Confirmed & settled payments
            </p>
          </div>
        </div>
      </div>

      {/* Main Navigation Tabs */}
      <div style={{ display: 'flex', borderBottom: '1px solid rgba(255, 255, 255, 0.15)', gap: '1.5rem' }}>
        <button
          onClick={() => setActiveTab('invoices')}
          style={{
            padding: '0.85rem 0.5rem',
            fontSize: '1rem',
            fontWeight: 700,
            color: activeTab === 'invoices' ? 'var(--gold-glow)' : 'var(--text-secondary)',
            borderBottom: activeTab === 'invoices' ? '2px solid #D2AD36' : '2px solid transparent',
            background: 'none',
            borderTop: 'none',
            borderLeft: 'none',
            borderRight: 'none',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <CreditCard size={18} />
          Invoices & Settlements
        </button>

        <button
          onClick={() => setActiveTab('wallet')}
          style={{
            padding: '0.85rem 0.5rem',
            fontSize: '1rem',
            fontWeight: 700,
            color: activeTab === 'wallet' ? 'var(--gold-glow)' : 'var(--text-secondary)',
            borderBottom: activeTab === 'wallet' ? '2px solid #D2AD36' : '2px solid transparent',
            background: 'none',
            borderTop: 'none',
            borderLeft: 'none',
            borderRight: 'none',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <Wallet size={18} />
          Family Wallet & Activity
        </button>

        <button
          onClick={() => setActiveTab('receipts')}
          style={{
            padding: '0.85rem 0.5rem',
            fontSize: '1rem',
            fontWeight: 700,
            color: activeTab === 'receipts' ? 'var(--gold-glow)' : 'var(--text-secondary)',
            borderBottom: activeTab === 'receipts' ? '2px solid #D2AD36' : '2px solid transparent',
            background: 'none',
            borderTop: 'none',
            borderLeft: 'none',
            borderRight: 'none',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <Receipt size={18} />
          Official Receipts
        </button>

        <button
          onClick={() => {
            setActiveTab('notifications');
            loadNotifications();
          }}
          id="tab-btn-notifications"
          style={{
            padding: '0.85rem 0.5rem',
            fontSize: '1rem',
            fontWeight: 700,
            color: activeTab === 'notifications' ? 'var(--gold-glow)' : 'var(--text-secondary)',
            borderBottom: activeTab === 'notifications' ? '2px solid #D2AD36' : '2px solid transparent',
            background: 'none',
            borderTop: 'none',
            borderLeft: 'none',
            borderRight: 'none',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <Bell size={18} />
          Notifications & Alerts
          {notifications.length > 0 && (
            <span
              style={{
                fontSize: '0.72rem',
                padding: '2px 7px',
                borderRadius: '10px',
                background: 'rgba(210, 173, 54, 0.2)',
                color: 'var(--gold-glow)',
                fontWeight: 800,
              }}
            >
              {notifications.length}
            </span>
          )}
        </button>
      </div>

      {/* TAB 1: INVOICES & SETTLEMENTS */}
      {activeTab === 'invoices' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Status Filter Sub-Bar */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              {['ALL', 'ISSUED', 'PARTIALLY_PAID', 'PAID'].map((statusKey) => (
                <button
                  key={statusKey}
                  onClick={() => setInvoiceStatusFilter(statusKey)}
                  style={{
                    padding: '0.4rem 0.85rem',
                    borderRadius: '6px',
                    fontSize: '0.8rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    border: invoiceStatusFilter === statusKey ? '1px solid rgba(255,255,255,0.4)' : '1px solid rgba(255,255,255,0.1)',
                    background: invoiceStatusFilter === statusKey ? 'rgba(255,255,255,0.15)' : 'rgba(255,255,255,0.03)',
                    color: '#FFFFFF',
                  }}
                >
                  {statusKey === 'ALL' ? 'All Invoices' : statusKey.replace('_', ' ')}
                </button>
              ))}
            </div>

            <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
              Showing {invoices.length} invoices
            </span>
          </div>

          {/* Invoices List */}
          {invoices.length === 0 ? (
            <div
              style={{
                padding: '3rem',
                textAlign: 'center',
                background: 'rgba(15, 39, 68, 0.4)',
                borderRadius: '12px',
                border: '1px dashed rgba(255, 255, 255, 0.15)',
              }}
            >
              <CheckCircle2 size={40} color="#039771" style={{ margin: '0 auto 1rem' }} />
              <h3 style={{ fontSize: '1.2rem', fontWeight: 700, margin: '0 0 0.5rem' }}>No Invoices Found</h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', maxWidth: '400px', margin: '0 auto' }}>
                There are no invoices matching the selected filter for your linked wards.
              </p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {invoices.map((inv) => {
                const isPaid = inv.status === 'PAID';
                const isPartial = inv.status === 'PARTIALLY_PAID';
                const hasBalance = inv.balanceRemaining > 0;
                const canPayWithWallet = hasBalance && walletBalance > 0;

                return (
                  <div
                    key={inv.id}
                    style={{
                      background: 'rgba(15, 39, 68, 0.65)',
                      border: '1px solid rgba(255, 255, 255, 0.1)',
                      borderRadius: '12px',
                      padding: '1.25rem 1.5rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '1rem',
                      transition: 'border 0.2s',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                          <span style={{ fontSize: '1.05rem', fontWeight: 800, color: '#FFFFFF' }}>
                            {inv.invoiceNumber}
                          </span>
                          <span
                            style={{
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              padding: '2px 8px',
                              borderRadius: '4px',
                              background:
                                isPaid
                                  ? 'rgba(3, 151, 113, 0.25)'
                                  : isPartial
                                  ? 'rgba(217, 119, 6, 0.25)'
                                  : 'rgba(225, 29, 72, 0.25)',
                              color:
                                isPaid
                                  ? '#5EEAD4'
                                  : isPartial
                                  ? '#FCD34D'
                                  : '#FDA4AF',
                              border:
                                isPaid
                                  ? '1px solid rgba(3, 151, 113, 0.5)'
                                  : isPartial
                                  ? '1px solid rgba(217, 119, 6, 0.5)'
                                  : '1px solid rgba(225, 29, 72, 0.5)',
                            }}
                          >
                            {inv.status}
                          </span>
                        </div>
                        <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', margin: '0.25rem 0 0' }}>
                          Ward: <strong style={{ color: '#FFFFFF' }}>{inv.studentName}</strong> ({inv.studentNumber}) • Due Date: {new Date(inv.dueDate).toLocaleDateString()}
                        </p>
                      </div>

                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Balance Remaining</div>
                        <div
                          style={{
                            fontSize: '1.4rem',
                            fontWeight: 800,
                            color: hasBalance ? '#F87171' : '#5EEAD4',
                          }}
                        >
                          {fmt(inv.balanceRemaining)}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                          Total: {fmt(inv.totalAmount)} | Paid: {fmt(inv.paidAmount)}
                        </div>
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'flex-end',
                        alignItems: 'center',
                        gap: '0.75rem',
                        borderTop: '1px solid rgba(255, 255, 255, 0.08)',
                        paddingTop: '0.85rem',
                        flexWrap: 'wrap',
                      }}
                    >
                      <button
                        onClick={() => setSelectedInvoiceForDetail(inv)}
                        style={{
                          padding: '0.45rem 0.9rem',
                          borderRadius: '6px',
                          border: '1px solid rgba(255,255,255,0.15)',
                          background: 'rgba(255,255,255,0.05)',
                          color: 'var(--text-primary)',
                          fontSize: '0.82rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.4rem',
                        }}
                      >
                        <Eye size={14} />
                        View Breakdown
                      </button>

                      {hasBalance && (
                        <>
                          <button
                            onClick={() => {
                              setSelectedInvoiceForWalletPay(inv);
                              setSpendAmount(Math.min(walletBalance, inv.balanceRemaining));
                            }}
                            disabled={!canPayWithWallet}
                            style={{
                              padding: '0.45rem 1rem',
                              borderRadius: '6px',
                              background: canPayWithWallet
                                ? 'linear-gradient(135deg, #039771 0%, #027A5B 100%)'
                                : 'rgba(255,255,255,0.08)',
                              color: canPayWithWallet ? '#FFFFFF' : 'rgba(255,255,255,0.3)',
                              border: 'none',
                              fontSize: '0.82rem',
                              fontWeight: 700,
                              cursor: canPayWithWallet ? 'pointer' : 'not-allowed',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.4rem',
                            }}
                          >
                            <Wallet size={14} />
                            Pay with Wallet {canPayWithWallet ? `(${fmt(walletBalance)} avail)` : '(No Funds)'}
                          </button>

                          <button
                            onClick={() => {
                              setSelectedInvoiceForOnlinePay(inv);
                              setOnlinePayAmount(inv.balanceRemaining);
                            }}
                            style={{
                              padding: '0.45rem 1rem',
                              borderRadius: '6px',
                              background: 'linear-gradient(135deg, #2563EB 0%, #1D4ED8 100%)',
                              color: '#FFFFFF',
                              border: 'none',
                              fontSize: '0.82rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.4rem',
                            }}
                          >
                            <CreditCard size={14} />
                            Pay Online (Paystack/Monnify)
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: FAMILY WALLET & ACTIVITY */}
      {activeTab === 'wallet' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {/* Main Wallet Hero Card */}
          <div
            style={{
              background: 'linear-gradient(135deg, rgba(3, 151, 113, 0.25) 0%, rgba(15, 39, 68, 0.9) 100%)',
              border: '1px solid rgba(3, 151, 113, 0.5)',
              borderRadius: '16px',
              padding: '2rem',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '1.5rem',
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#5EEAD4' }}>
                <ShieldCheck size={20} />
                <span style={{ fontSize: '0.85rem', fontWeight: 700, letterSpacing: '0.05em' }}>
                  PROTECTED STORED-VALUE TRUST ACCOUNT
                </span>
              </div>
              <h2 style={{ fontSize: '2.5rem', fontWeight: 800, color: '#FFFFFF', margin: '0.5rem 0 0.25rem' }}>
                {fmt(walletBalance)}
              </h2>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', margin: 0 }}>
                Family Wallet #{overview?.familyWallet?.walletNumber} • Eligible for all {overview?.wards?.length || 0} linked wards
              </p>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', minWidth: '220px' }}>
              <button
                onClick={() => {
                  setShowTopUpModal(true);
                  setTopUpResult(null);
                }}
                style={{
                  padding: '0.75rem 1.5rem',
                  borderRadius: '10px',
                  background: 'linear-gradient(135deg, #039771 0%, #027A5B 100%)',
                  color: '#FFFFFF',
                  border: 'none',
                  fontWeight: 700,
                  fontSize: '0.95rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.5rem',
                  boxShadow: '0 4px 15px rgba(3, 151, 113, 0.4)',
                }}
              >
                <Wallet size={18} />
                Instant Wallet Top-Up
              </button>
            </div>
          </div>

          {/* Wallet Transaction History Table */}
          <div
            style={{
              background: 'rgba(15, 39, 68, 0.65)',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: '12px',
              padding: '1.5rem',
            }}
          >
            <h3 style={{ fontSize: '1.15rem', fontWeight: 700, color: '#FFFFFF', margin: '0 0 1rem' }}>
              Family Wallet Transaction History
            </h3>

            {walletTransactions.length === 0 ? (
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', textAlign: 'center', padding: '2rem 0' }}>
                No wallet transactions recorded yet.
              </p>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.1)', textAlign: 'left', color: 'var(--text-secondary)' }}>
                      <th style={{ padding: '0.75rem 0.5rem' }}>Transaction Ref</th>
                      <th style={{ padding: '0.75rem 0.5rem' }}>Date</th>
                      <th style={{ padding: '0.75rem 0.5rem' }}>Type</th>
                      <th style={{ padding: '0.75rem 0.5rem' }}>Channel</th>
                      <th style={{ padding: '0.75rem 0.5rem', textAlign: 'right' }}>Amount</th>
                      <th style={{ padding: '0.75rem 0.5rem', textAlign: 'right' }}>Balance After</th>
                      <th style={{ padding: '0.75rem 0.5rem' }}>Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {walletTransactions.map((tx) => {
                      const isCredit = tx.direction === 'CREDIT';
                      return (
                        <tr key={tx.id} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
                          <td style={{ padding: '0.75rem 0.5rem', fontWeight: 600, color: '#FFFFFF' }}>
                            {tx.transactionNumber}
                          </td>
                          <td style={{ padding: '0.75rem 0.5rem', color: 'var(--text-secondary)' }}>
                            {new Date(tx.createdAt).toLocaleDateString()}
                          </td>
                          <td style={{ padding: '0.75rem 0.5rem' }}>
                            <span
                              style={{
                                fontSize: '0.75rem',
                                padding: '2px 8px',
                                borderRadius: '4px',
                                background: isCredit ? 'rgba(3, 151, 113, 0.25)' : 'rgba(225, 29, 72, 0.25)',
                                color: isCredit ? '#5EEAD4' : '#FDA4AF',
                                fontWeight: 700,
                              }}
                            >
                              {tx.type}
                            </span>
                          </td>
                          <td style={{ padding: '0.75rem 0.5rem', color: 'var(--text-secondary)' }}>
                            {tx.channel}
                          </td>
                          <td
                            style={{
                              padding: '0.75rem 0.5rem',
                              textAlign: 'right',
                              fontWeight: 700,
                              color: isCredit ? '#5EEAD4' : '#FDA4AF',
                            }}
                          >
                            {isCredit ? `+${fmt(tx.amount)}` : `-${fmt(tx.amount)}`}
                          </td>
                          <td style={{ padding: '0.75rem 0.5rem', textAlign: 'right', fontWeight: 600, color: '#FFFFFF' }}>
                            {fmt(tx.balanceAfter)}
                          </td>
                          <td style={{ padding: '0.75rem 0.5rem', color: 'var(--text-secondary)', maxWidth: '240px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {tx.notes || '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: OFFICIAL RECEIPTS */}
      {activeTab === 'receipts' && (
        <div
          style={{
            background: 'rgba(15, 39, 68, 0.65)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            borderRadius: '12px',
            padding: '1.5rem',
          }}
        >
          <h3 style={{ fontSize: '1.15rem', fontWeight: 700, color: '#FFFFFF', margin: '0 0 1rem' }}>
            Official Payment Receipts
          </h3>

          {receipts.length === 0 ? (
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', textAlign: 'center', padding: '2rem 0' }}>
              No receipts generated yet for your linked wards.
            </p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.1)', textAlign: 'left', color: 'var(--text-secondary)' }}>
                    <th style={{ padding: '0.75rem 0.5rem' }}>Receipt Number</th>
                    <th style={{ padding: '0.75rem 0.5rem' }}>Date</th>
                    <th style={{ padding: '0.75rem 0.5rem' }}>Ward</th>
                    <th style={{ padding: '0.75rem 0.5rem' }}>Channel</th>
                    <th style={{ padding: '0.75rem 0.5rem', textAlign: 'right' }}>Total Amount</th>
                    <th style={{ padding: '0.75rem 0.5rem', textAlign: 'center' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {receipts.map((rcpt) => (
                    <tr key={rcpt.id} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
                      <td style={{ padding: '0.75rem 0.5rem', fontWeight: 700, color: '#5EEAD4' }}>
                        {rcpt.receiptNumber}
                      </td>
                      <td style={{ padding: '0.75rem 0.5rem', color: 'var(--text-secondary)' }}>
                        {new Date(rcpt.receiptDate).toLocaleDateString()}
                      </td>
                      <td style={{ padding: '0.75rem 0.5rem', color: '#FFFFFF', fontWeight: 600 }}>
                        {rcpt.studentName}
                      </td>
                      <td style={{ padding: '0.75rem 0.5rem', color: 'var(--text-secondary)' }}>
                        {rcpt.paymentChannel}
                      </td>
                      <td style={{ padding: '0.75rem 0.5rem', textAlign: 'right', fontWeight: 700, color: '#FFFFFF' }}>
                        {fmt(rcpt.totalAmount)}
                      </td>
                      <td style={{ padding: '0.75rem 0.5rem', textAlign: 'center' }}>
                        <button
                          onClick={() => setSelectedReceiptForView(rcpt)}
                          style={{
                            padding: '0.35rem 0.75rem',
                            borderRadius: '6px',
                            background: 'rgba(255, 255, 255, 0.08)',
                            color: '#FFFFFF',
                            border: '1px solid rgba(255, 255, 255, 0.15)',
                            fontSize: '0.8rem',
                            fontWeight: 600,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                          }}
                        >
                          <Printer size={13} />
                          View Receipt
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: NOTIFICATIONS & ALERTS */}
      {activeTab === 'notifications' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Metrics summary banner */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '1rem',
            }}
          >
            <div
              style={{
                background: 'rgba(15, 39, 68, 0.65)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '12px',
                padding: '1.25rem',
                display: 'flex',
                alignItems: 'center',
                gap: '1rem',
              }}
            >
              <div
                style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: '10px',
                  background: 'rgba(3, 151, 113, 0.15)',
                  color: '#5EEAD4',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <CheckCheck size={22} />
              </div>
              <div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Delivered Alerts</div>
                <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#FFFFFF' }}>
                  {notifications.filter((n) => n.status === 'DELIVERED').length}
                </div>
              </div>
            </div>

            <div
              style={{
                background: 'rgba(15, 39, 68, 0.65)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '12px',
                padding: '1.25rem',
                display: 'flex',
                alignItems: 'center',
                gap: '1rem',
              }}
            >
              <div
                style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: '10px',
                  background: 'rgba(56, 189, 248, 0.15)',
                  color: '#38BDF8',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Send size={22} />
              </div>
              <div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>In-Transit / Sent</div>
                <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#FFFFFF' }}>
                  {notifications.filter((n) => n.status === 'SENT' || n.status === 'PENDING').length}
                </div>
              </div>
            </div>

            <div
              style={{
                background: 'rgba(15, 39, 68, 0.65)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '12px',
                padding: '1.25rem',
                display: 'flex',
                alignItems: 'center',
                gap: '1rem',
              }}
            >
              <div
                style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: '10px',
                  background: 'rgba(210, 173, 54, 0.15)',
                  color: 'var(--gold-glow)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Bell size={22} />
              </div>
              <div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Total Audit Logs</div>
                <div style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--gold-glow)' }}>
                  {notifications.length}
                </div>
              </div>
            </div>

            <div
              style={{
                background: 'rgba(15, 39, 68, 0.65)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '12px',
                padding: '1.25rem',
                display: 'flex',
                alignItems: 'center',
                gap: '1rem',
              }}
            >
              <div
                style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: '10px',
                  background: 'rgba(99, 102, 241, 0.15)',
                  color: '#818CF8',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <ShieldCheck size={22} />
              </div>
              <div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Channel Security</div>
                <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#FFFFFF' }}>
                  HMAC Verified
                </div>
              </div>
            </div>
          </div>

          {/* Table Container */}
          <div
            id="notification-history-ledger"
            style={{
              background: 'rgba(15, 39, 68, 0.65)',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: '12px',
              padding: '1.5rem',
            }}
          >
            {/* Filter Bar */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.25rem' }}>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                {['ALL', 'DELIVERED', 'SENT', 'FAILED', 'PENDING'].map((statusKey) => (
                  <button
                    key={statusKey}
                    onClick={() => setNotificationStatusFilter(statusKey)}
                    style={{
                      padding: '0.45rem 0.9rem',
                      borderRadius: '8px',
                      fontSize: '0.82rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      border: '1px solid',
                      borderColor: notificationStatusFilter === statusKey ? '#D2AD36' : 'rgba(255, 255, 255, 0.12)',
                      background: notificationStatusFilter === statusKey ? 'rgba(210, 173, 54, 0.15)' : 'rgba(255, 255, 255, 0.04)',
                      color: notificationStatusFilter === statusKey ? 'var(--gold-glow)' : 'var(--text-secondary)',
                    }}
                  >
                    {statusKey === 'ALL' ? 'All Alerts' : statusKey}
                  </button>
                ))}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <button
                  onClick={() => {
                    loadPreferences();
                    setShowPreferencesModal(true);
                  }}
                  id="btn-open-alert-preferences-tab"
                  style={{
                    padding: '0.45rem 0.9rem',
                    borderRadius: '8px',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    border: '1px solid rgba(210, 173, 54, 0.3)',
                    background: 'rgba(210, 173, 54, 0.1)',
                    color: 'var(--gold-glow)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                  }}
                >
                  <Sliders size={14} />
                  Configure Preferences
                </button>
              </div>
            </div>

            {notifications.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-secondary)' }}>
                <Bell size={40} style={{ opacity: 0.3, marginBottom: '0.75rem' }} />
                <p style={{ margin: 0, fontSize: '0.95rem' }}>No payment notifications or alerts found for this filter.</p>
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.88rem' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.1)', textAlign: 'left', color: 'var(--text-secondary)' }}>
                      <th style={{ padding: '0.75rem 0.5rem' }}>Channel</th>
                      <th style={{ padding: '0.75rem 0.5rem' }}>Event / Title</th>
                      <th style={{ padding: '0.75rem 0.5rem' }}>Recipient</th>
                      <th style={{ padding: '0.75rem 0.5rem' }}>Status</th>
                      <th style={{ padding: '0.75rem 0.5rem' }}>Dispatched At</th>
                      <th style={{ padding: '0.75rem 0.5rem', textAlign: 'center' }}>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {notifications.map((notif) => {
                      const isDelivered = notif.status === 'DELIVERED';
                      const isSent = notif.status === 'SENT';
                      const isFailed = notif.status === 'FAILED';
                      const isPending = notif.status === 'PENDING' || notif.status === 'PROCESSING' || notif.status === 'RETRYING';

                      const statusBg = isDelivered ? 'rgba(3, 151, 113, 0.18)' : isSent ? 'rgba(56, 189, 248, 0.18)' : isFailed ? 'rgba(225, 29, 72, 0.18)' : 'rgba(245, 158, 11, 0.18)';
                      const statusColor = isDelivered ? '#5EEAD4' : isSent ? '#38BDF8' : isFailed ? '#FDA4AF' : '#FCD34D';

                      const isWhatsApp = notif.channel === 'WHATSAPP';

                      const readableEvent = notif.eventType
                        .replace(/_/g, ' ')
                        .toLowerCase()
                        .replace(/\b\w/g, (c) => c.toUpperCase());

                      return (
                        <tr
                          key={notif.id}
                          className="notification-ledger-row"
                          style={{
                            borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
                            transition: 'background 0.15s ease',
                          }}
                          onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(255, 255, 255, 0.03)')}
                          onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                        >
                          <td style={{ padding: '0.85rem 0.5rem' }}>
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                                padding: '3px 8px',
                                borderRadius: '6px',
                                fontSize: '0.78rem',
                                fontWeight: 700,
                                background: isWhatsApp ? 'rgba(37, 211, 102, 0.15)' : 'rgba(56, 189, 248, 0.15)',
                                color: isWhatsApp ? '#4ADE80' : '#38BDF8',
                              }}
                            >
                              {isWhatsApp ? <MessageSquare size={13} /> : <Mail size={13} />}
                              {notif.channel}
                            </span>
                          </td>
                          <td style={{ padding: '0.85rem 0.5rem' }}>
                            <div style={{ fontWeight: 600, color: '#FFFFFF' }}>{readableEvent}</div>
                            {notif.subject && (
                              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '2px', maxWidth: '320px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {notif.subject}
                              </div>
                            )}
                          </td>
                          <td style={{ padding: '0.85rem 0.5rem', color: 'var(--text-secondary)', fontFamily: 'monospace', fontSize: '0.82rem' }}>
                            {notif.recipient}
                          </td>
                          <td style={{ padding: '0.85rem 0.5rem' }}>
                            <span
                              className={`status-badge-${notif.status.toLowerCase()}`}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.3rem',
                                padding: '3px 9px',
                                borderRadius: '12px',
                                fontSize: '0.75rem',
                                fontWeight: 800,
                                background: statusBg,
                                color: statusColor,
                              }}
                            >
                              {isDelivered && <CheckCheck size={12} />}
                              {isSent && <Send size={12} />}
                              {isFailed && <AlertTriangle size={12} />}
                              {isPending && <Clock size={12} />}
                              {notif.status}
                            </span>
                          </td>
                          <td style={{ padding: '0.85rem 0.5rem', color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
                            {new Date(notif.createdAt).toLocaleString(undefined, {
                              year: 'numeric',
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </td>
                          <td style={{ padding: '0.85rem 0.5rem', textAlign: 'center' }}>
                            <button
                              onClick={() => setSelectedNotificationForDetail(notif)}
                              className="btn-view-alert-details"
                              style={{
                                padding: '0.35rem 0.75rem',
                                borderRadius: '6px',
                                background: 'rgba(255, 255, 255, 0.08)',
                                color: '#FFFFFF',
                                border: '1px solid rgba(255, 255, 255, 0.15)',
                                fontSize: '0.8rem',
                                fontWeight: 600,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                              }}
                            >
                              <Eye size={13} />
                              View
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL 1: INVOICE BREAKDOWN DETAILS */}
      {selectedInvoiceForDetail && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.75)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1.5rem',
          }}
        >
          <div
            style={{
              background: '#0A192E',
              border: '1px solid rgba(255, 255, 255, 0.2)',
              borderRadius: '16px',
              padding: '2rem',
              maxWidth: '600px',
              width: '100%',
              display: 'flex',
              flexDirection: 'column',
              gap: '1.25rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <h3 style={{ fontSize: '1.35rem', fontWeight: 800, margin: 0, color: '#FFFFFF' }}>
                  Invoice Breakdown: {selectedInvoiceForDetail.invoiceNumber}
                </h3>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', margin: '0.25rem 0 0' }}>
                  Ward: {selectedInvoiceForDetail.studentName} ({selectedInvoiceForDetail.studentNumber})
                </p>
              </div>
              <button
                onClick={() => setSelectedInvoiceForDetail(null)}
                style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Line Items */}
            <div style={{ borderTop: '1px solid rgba(255, 255, 255, 0.1)', paddingTop: '1rem' }}>
              <h4 style={{ fontSize: '0.95rem', fontWeight: 700, margin: '0 0 0.75rem', color: '#D2AD36' }}>
                Itemized Levies & Fees
              </h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                {selectedInvoiceForDetail.items?.map((item) => (
                  <div
                    key={item.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      padding: '0.65rem 0.85rem',
                      borderRadius: '8px',
                      background: 'rgba(255, 255, 255, 0.04)',
                      fontSize: '0.88rem',
                    }}
                  >
                    <span>{item.name}</span>
                    <strong style={{ color: '#FFFFFF' }}>{fmt(item.totalAmount)}</strong>
                  </div>
                ))}
              </div>
            </div>

            {/* Payment Summary */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                padding: '1rem',
                borderRadius: '8px',
                background: 'rgba(15, 39, 68, 0.8)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
              }}
            >
              <div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Total Invoiced</div>
                <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#FFFFFF' }}>
                  {fmt(selectedInvoiceForDetail.totalAmount)}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Total Paid</div>
                <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#5EEAD4' }}>
                  {fmt(selectedInvoiceForDetail.paidAmount)}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Remaining Balance</div>
                <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#FDA4AF' }}>
                  {fmt(selectedInvoiceForDetail.balanceRemaining)}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
              <button
                type="button"
                id="btn-download-guardian-invoice-pdf"
                onClick={() => {
                  downloadPdf(`api/v1/finance/guardian/invoices/${selectedInvoiceForDetail.id}/pdf?schoolId=${schoolId}`, `invoice-${selectedInvoiceForDetail.invoiceNumber}.pdf`);
                }}
                style={{
                  padding: '0.6rem 1.25rem',
                  borderRadius: '8px',
                  background: 'linear-gradient(135deg, #2563EB 0%, #1D4ED8 100%)',
                  color: '#FFFFFF',
                  border: 'none',
                  fontWeight: 600,
                  fontSize: '0.85rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                }}
              >
                <Download size={14} />
                <span>Download PDF</span>
              </button>
              <button
                onClick={() => setSelectedInvoiceForDetail(null)}
                style={{
                  padding: '0.6rem 1.5rem',
                  borderRadius: '8px',
                  background: 'rgba(255, 255, 255, 0.1)',
                  color: '#FFFFFF',
                  border: 'none',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: SPEND FAMILY WALLET ON INVOICE */}
      {selectedInvoiceForWalletPay && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.75)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1.5rem',
          }}
        >
          <div
            style={{
              background: '#0A192E',
              border: '1px solid rgba(3, 151, 113, 0.5)',
              borderRadius: '16px',
              padding: '2rem',
              maxWidth: '520px',
              width: '100%',
              display: 'flex',
              flexDirection: 'column',
              gap: '1.25rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <h3 style={{ fontSize: '1.35rem', fontWeight: 800, margin: 0, color: '#FFFFFF' }}>
                  Settle with Family Wallet
                </h3>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', margin: '0.25rem 0 0' }}>
                  Apply pre-funded wallet credits to invoice {selectedInvoiceForWalletPay.invoiceNumber}
                </p>
              </div>
              <button
                onClick={() => setSelectedInvoiceForWalletPay(null)}
                style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}
              >
                <X size={20} />
              </button>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '1rem',
                padding: '1rem',
                borderRadius: '8px',
                background: 'rgba(15, 39, 68, 0.7)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
              }}
            >
              <div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Available in Wallet</div>
                <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#5EEAD4' }}>
                  {fmt(walletBalance)}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Invoice Due</div>
                <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#FDA4AF' }}>
                  {fmt(selectedInvoiceForWalletPay.balanceRemaining)}
                </div>
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.4rem', color: '#FFFFFF' }}>
                Payment Amount (₦)
              </label>
              <input
                type="number"
                min="100"
                max={Math.min(walletBalance, selectedInvoiceForWalletPay.balanceRemaining)}
                value={spendAmount}
                onChange={(e) => setSpendAmount(Number(e.target.value))}
                style={{
                  width: '100%',
                  padding: '0.75rem 1rem',
                  borderRadius: '8px',
                  background: 'rgba(255, 255, 255, 0.05)',
                  border: '1px solid rgba(255, 255, 255, 0.2)',
                  color: '#FFFFFF',
                  fontSize: '1.2rem',
                  fontWeight: 700,
                  outline: 'none',
                }}
              />
              <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => setSpendAmount(Math.min(walletBalance, selectedInvoiceForWalletPay.balanceRemaining))}
                  style={{
                    padding: '3px 8px',
                    borderRadius: '4px',
                    background: 'rgba(210, 173, 54, 0.2)',
                    color: '#F6E05E',
                    border: '1px solid rgba(210, 173, 54, 0.4)',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Pay Max Possible ({fmt(Math.min(walletBalance, selectedInvoiceForWalletPay.balanceRemaining))})
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
              <button
                type="button"
                onClick={() => setSelectedInvoiceForWalletPay(null)}
                style={{
                  padding: '0.65rem 1.25rem',
                  borderRadius: '8px',
                  background: 'rgba(255, 255, 255, 0.1)',
                  color: '#FFFFFF',
                  border: 'none',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSpendWallet}
                disabled={isSubmittingSpend || spendAmount <= 0}
                style={{
                  padding: '0.65rem 1.5rem',
                  borderRadius: '8px',
                  background: 'linear-gradient(135deg, #039771 0%, #027A5B 100%)',
                  color: '#FFFFFF',
                  border: 'none',
                  fontWeight: 700,
                  cursor: isSubmittingSpend ? 'not-allowed' : 'pointer',
                }}
              >
                {isSubmittingSpend ? 'Settling...' : `Confirm ₦${spendAmount.toLocaleString()} Settlement`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: TOP UP WALLET MODAL WITH TRANSPARENT FEE BREAKDOWN */}
      {showTopUpModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.75)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1.5rem',
          }}
        >
          <div
            style={{
              background: '#0A192E',
              border: '1px solid rgba(210, 173, 54, 0.5)',
              borderRadius: '16px',
              padding: '2rem',
              maxWidth: '560px',
              width: '100%',
              display: 'flex',
              flexDirection: 'column',
              gap: '1.25rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <h3 style={{ fontSize: '1.35rem', fontWeight: 800, margin: 0, color: '#FFFFFF' }}>
                  Fund Family Wallet
                </h3>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', margin: '0.25rem 0 0' }}>
                  Add stored-value balance for swift fee settlement across all your linked children.
                </p>
              </div>
              <button
                onClick={() => {
                  setShowTopUpModal(false);
                  setTopUpResult(null);
                }}
                style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}
              >
                <X size={20} />
              </button>
            </div>

            {!topUpResult ? (
              <>
                {/* Provider Selection */}
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.5rem', color: '#FFFFFF' }}>
                    Select Gateway Provider
                  </label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                    <button
                      type="button"
                      onClick={() => setTopUpProvider('PAYSTACK')}
                      style={{
                        padding: '0.75rem',
                        borderRadius: '8px',
                        background: topUpProvider === 'PAYSTACK' ? 'rgba(3, 151, 113, 0.25)' : 'rgba(255, 255, 255, 0.05)',
                        border: topUpProvider === 'PAYSTACK' ? '2px solid #039771' : '1px solid rgba(255, 255, 255, 0.1)',
                        color: '#FFFFFF',
                        fontWeight: 700,
                        cursor: 'pointer',
                        textAlign: 'center',
                      }}
                    >
                      Paystack
                    </button>
                    <button
                      type="button"
                      onClick={() => setTopUpProvider('MONNIFY')}
                      style={{
                        padding: '0.75rem',
                        borderRadius: '8px',
                        background: topUpProvider === 'MONNIFY' ? 'rgba(3, 151, 113, 0.25)' : 'rgba(255, 255, 255, 0.05)',
                        border: topUpProvider === 'MONNIFY' ? '2px solid #039771' : '1px solid rgba(255, 255, 255, 0.1)',
                        color: '#FFFFFF',
                        fontWeight: 700,
                        cursor: 'pointer',
                        textAlign: 'center',
                      }}
                    >
                      Monnify
                    </button>
                  </div>
                </div>

                {/* Amount Input & Pills */}
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.4rem', color: '#FFFFFF' }}>
                    Deposit Amount to Credit (₦)
                  </label>
                  <input
                    type="number"
                    min="1000"
                    step="5000"
                    value={topUpAmount}
                    onChange={(e) => setTopUpAmount(Number(e.target.value))}
                    style={{
                      width: '100%',
                      padding: '0.75rem 1rem',
                      borderRadius: '8px',
                      background: 'rgba(255, 255, 255, 0.05)',
                      border: '1px solid rgba(255, 255, 255, 0.2)',
                      color: '#FFFFFF',
                      fontSize: '1.25rem',
                      fontWeight: 700,
                      outline: 'none',
                    }}
                  />
                  <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem', flexWrap: 'wrap' }}>
                    {[10000, 25000, 50000, 100000].map((pillVal) => (
                      <button
                        key={pillVal}
                        type="button"
                        onClick={() => setTopUpAmount(pillVal)}
                        style={{
                          padding: '3px 10px',
                          borderRadius: '6px',
                          background: topUpAmount === pillVal ? 'rgba(3, 151, 113, 0.3)' : 'rgba(255, 255, 255, 0.05)',
                          color: topUpAmount === pillVal ? '#5EEAD4' : 'var(--text-secondary)',
                          border: '1px solid rgba(255, 255, 255, 0.1)',
                          fontSize: '0.78rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        +{fmt(pillVal)}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Transparent Commercial Fee Breakdown */}
                <div
                  style={{
                    background: 'rgba(15, 39, 68, 0.75)',
                    border: '1px solid rgba(255, 255, 255, 0.12)',
                    borderRadius: '10px',
                    padding: '1rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.5rem',
                    fontSize: '0.88rem',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)' }}>
                    <span>Wallet Credit Deposit:</span>
                    <strong style={{ color: '#FFFFFF' }}>{fmt(topUpCalculations.net)}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)' }}>
                    <span>Gateway Processing Fee:</span>
                    <span>{fmt(topUpCalculations.fee)}</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', color: '#5EEAD4' }}>
                    <span>SchoolOS Platform Fee:</span>
                    <strong>₦0.00 (Free to Parent)</strong>
                  </div>
                  <div
                    style={{
                      borderTop: '1px solid rgba(255, 255, 255, 0.1)',
                      paddingTop: '0.5rem',
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: '1.05rem',
                      fontWeight: 800,
                      color: '#F6E05E',
                    }}
                  >
                    <span>Total Debit Payable:</span>
                    <span>{fmt(topUpCalculations.gross)}</span>
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
                  <button
                    type="button"
                    onClick={() => setShowTopUpModal(false)}
                    style={{
                      padding: '0.65rem 1.25rem',
                      borderRadius: '8px',
                      background: 'rgba(255, 255, 255, 0.1)',
                      color: '#FFFFFF',
                      border: 'none',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleInitializeTopUp}
                    disabled={isSubmittingTopUp || topUpAmount <= 0}
                    style={{
                      padding: '0.65rem 1.5rem',
                      borderRadius: '8px',
                      background: 'linear-gradient(135deg, #039771 0%, #027A5B 100%)',
                      color: '#FFFFFF',
                      border: 'none',
                      fontWeight: 700,
                      cursor: isSubmittingTopUp ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {isSubmittingTopUp ? 'Connecting...' : `Proceed to Pay ${fmt(topUpCalculations.gross)}`}
                  </button>
                </div>
              </>
            ) : (
              /* Top-Up Handshake Ready View */
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', textAlign: 'center', padding: '1rem 0' }}>
                <CheckCircle2 size={48} color="#039771" style={{ margin: '0 auto' }} />
                <h4 style={{ fontSize: '1.25rem', fontWeight: 800, color: '#FFFFFF', margin: 0 }}>
                  Gateway Handshake Initialized
                </h4>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', margin: 0 }}>
                  Transaction Reference: <strong style={{ color: '#5EEAD4' }}>{topUpResult.reference}</strong>
                </p>

                <div
                  style={{
                    background: 'rgba(15, 39, 68, 0.8)',
                    borderRadius: '8px',
                    padding: '1rem',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    textAlign: 'left',
                    fontSize: '0.85rem',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.35rem' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>Target Wallet:</span>
                    <strong style={{ color: '#FFFFFF' }}>#{overview?.familyWallet?.walletNumber}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.35rem' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>Net Wallet Credit:</span>
                    <strong style={{ color: '#5EEAD4' }}>{fmt(topUpResult.walletAmount)}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>Total Charged:</span>
                    <strong style={{ color: '#F6E05E' }}>{fmt(topUpResult.totalPayable)}</strong>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center', marginTop: '0.5rem' }}>
                  <button
                    onClick={() => handleSimulateTopUpSettlement(topUpResult.reference)}
                    style={{
                      padding: '0.75rem 1.5rem',
                      borderRadius: '8px',
                      background: 'linear-gradient(135deg, #039771 0%, #027A5B 100%)',
                      color: '#FFFFFF',
                      border: 'none',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Simulate Sandbox Instant Approval
                  </button>
                  <button
                    onClick={() => {
                      setShowTopUpModal(false);
                      setTopUpResult(null);
                    }}
                    style={{
                      padding: '0.75rem 1.25rem',
                      borderRadius: '8px',
                      background: 'rgba(255, 255, 255, 0.1)',
                      color: '#FFFFFF',
                      border: 'none',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Close
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL 4: ONLINE INVOICE PAYMENT MODAL */}
      {selectedInvoiceForOnlinePay && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.75)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1.5rem',
          }}
        >
          <div
            style={{
              background: '#0A192E',
              border: '1px solid rgba(37, 99, 235, 0.5)',
              borderRadius: '16px',
              padding: '2rem',
              maxWidth: '520px',
              width: '100%',
              display: 'flex',
              flexDirection: 'column',
              gap: '1.25rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <h3 style={{ fontSize: '1.35rem', fontWeight: 800, margin: 0, color: '#FFFFFF' }}>
                  Pay Invoice Online
                </h3>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', margin: '0.25rem 0 0' }}>
                  Direct online settlement for {selectedInvoiceForOnlinePay.invoiceNumber}
                </p>
              </div>
              <button
                onClick={() => setSelectedInvoiceForOnlinePay(null)}
                style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Provider Selection */}
            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '0.5rem', color: '#FFFFFF' }}>
                Select Gateway Provider
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <button
                  type="button"
                  onClick={() => setOnlinePayProvider('PAYSTACK')}
                  style={{
                    padding: '0.75rem',
                    borderRadius: '8px',
                    background: onlinePayProvider === 'PAYSTACK' ? 'rgba(37, 99, 235, 0.25)' : 'rgba(255, 255, 255, 0.05)',
                    border: onlinePayProvider === 'PAYSTACK' ? '2px solid #2563EB' : '1px solid rgba(255, 255, 255, 0.1)',
                    color: '#FFFFFF',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Paystack
                </button>
                <button
                  type="button"
                  onClick={() => setOnlinePayProvider('MONNIFY')}
                  style={{
                    padding: '0.75rem',
                    borderRadius: '8px',
                    background: onlinePayProvider === 'MONNIFY' ? 'rgba(37, 99, 235, 0.25)' : 'rgba(255, 255, 255, 0.05)',
                    border: onlinePayProvider === 'MONNIFY' ? '2px solid #2563EB' : '1px solid rgba(255, 255, 255, 0.1)',
                    color: '#FFFFFF',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Monnify
                </button>
              </div>
            </div>

            {/* Fee Breakdown */}
            <div
              style={{
                background: 'rgba(15, 39, 68, 0.75)',
                border: '1px solid rgba(255, 255, 255, 0.12)',
                borderRadius: '10px',
                padding: '1rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.5rem',
                fontSize: '0.88rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)' }}>
                <span>Invoice Amount to Pay:</span>
                <strong style={{ color: '#FFFFFF' }}>{fmt(onlinePayCalculations.net)}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-secondary)' }}>
                <span>Gateway Processing Fee:</span>
                <span>{fmt(onlinePayCalculations.fee)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#5EEAD4' }}>
                <span>SchoolOS Platform Fee:</span>
                <strong>₦0.00 (Zero Fee to Parent)</strong>
              </div>
              <div
                style={{
                  borderTop: '1px solid rgba(255, 255, 255, 0.1)',
                  paddingTop: '0.5rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: '1.05rem',
                  fontWeight: 800,
                  color: '#F6E05E',
                }}
              >
                <span>Total Debit Payable:</span>
                <span>{fmt(onlinePayCalculations.gross)}</span>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
              <button
                type="button"
                onClick={() => setSelectedInvoiceForOnlinePay(null)}
                style={{
                  padding: '0.65rem 1.25rem',
                  borderRadius: '8px',
                  background: 'rgba(255, 255, 255, 0.1)',
                  color: '#FFFFFF',
                  border: 'none',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleInitializeOnlinePay}
                disabled={isSubmittingOnlinePay}
                style={{
                  padding: '0.65rem 1.5rem',
                  borderRadius: '8px',
                  background: 'linear-gradient(135deg, #2563EB 0%, #1D4ED8 100%)',
                  color: '#FFFFFF',
                  border: 'none',
                  fontWeight: 700,
                  cursor: isSubmittingOnlinePay ? 'not-allowed' : 'pointer',
                }}
              >
                {isSubmittingOnlinePay ? 'Connecting...' : `Pay ${fmt(onlinePayCalculations.gross)} Now`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 5: OFFICIAL PRINTABLE RECEIPT MODAL */}
      {selectedReceiptForView && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.75)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1.5rem',
          }}
        >
          <div
            style={{
              background: '#FFFFFF',
              color: '#0A192E',
              borderRadius: '16px',
              padding: '2.5rem',
              maxWidth: '580px',
              width: '100%',
              display: 'flex',
              flexDirection: 'column',
              gap: '1.5rem',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '2px solid #E2E8F0', paddingBottom: '1rem' }}>
              <div>
                <h3 style={{ fontSize: '1.5rem', fontWeight: 800, margin: 0, color: '#0A192E' }}>
                  OFFICIAL PAYMENT RECEIPT
                </h3>
                <p style={{ color: '#64748B', fontSize: '0.85rem', margin: '0.25rem 0 0' }}>
                  SchoolOS Verified Settlement Document
                </p>
              </div>
              <button
                onClick={() => setSelectedReceiptForView(null)}
                style={{ background: 'none', border: 'none', color: '#64748B', cursor: 'pointer' }}
              >
                <X size={20} />
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', fontSize: '0.9rem' }}>
              <div>
                <div style={{ color: '#64748B', fontSize: '0.78rem' }}>RECEIPT NUMBER</div>
                <strong style={{ fontSize: '1.1rem', color: '#039771' }}>{selectedReceiptForView.receiptNumber}</strong>
              </div>
              <div>
                <div style={{ color: '#64748B', fontSize: '0.78rem' }}>DATE ISSUED</div>
                <strong style={{ color: '#0A192E' }}>{new Date(selectedReceiptForView.receiptDate).toLocaleString()}</strong>
              </div>
              <div>
                <div style={{ color: '#64748B', fontSize: '0.78rem' }}>STUDENT / WARD</div>
                <strong style={{ color: '#0A192E' }}>{selectedReceiptForView.studentName}</strong>
              </div>
              <div>
                <div style={{ color: '#64748B', fontSize: '0.78rem' }}>PAYMENT CHANNEL</div>
                <strong style={{ color: '#0A192E' }}>{selectedReceiptForView.paymentChannel}</strong>
              </div>
            </div>

            <div
              style={{
                background: '#F8FAFC',
                border: '1px solid #E2E8F0',
                borderRadius: '8px',
                padding: '1.25rem',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <span style={{ fontSize: '1rem', fontWeight: 700, color: '#0A192E' }}>Total Amount Paid:</span>
              <span style={{ fontSize: '1.75rem', fontWeight: 800, color: '#039771' }}>
                {fmt(selectedReceiptForView.totalAmount)}
              </span>
            </div>

            {selectedReceiptForView.notes && (
              <p style={{ color: '#64748B', fontSize: '0.8rem', margin: 0, fontStyle: 'italic' }}>
                Note: {selectedReceiptForView.notes}
              </p>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', borderTop: '1px solid #E2E8F0', paddingTop: '1rem' }}>
              <button
                type="button"
                id="btn-download-guardian-receipt-pdf"
                onClick={() => {
                  downloadPdf(`api/v1/finance/guardian/receipts/${selectedReceiptForView.id}/pdf?schoolId=${schoolId}`, `receipt-${selectedReceiptForView.receiptNumber}.pdf`);
                }}
                style={{
                  padding: '0.65rem 1.25rem',
                  borderRadius: '8px',
                  background: '#039771',
                  color: '#FFFFFF',
                  border: 'none',
                  fontWeight: 600,
                  fontSize: '0.88rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                }}
              >
                <Download size={16} />
                Download PDF
              </button>
              <button
                onClick={() => window.print()}
                style={{
                  padding: '0.65rem 1.25rem',
                  borderRadius: '8px',
                  background: '#0A192E',
                  color: '#FFFFFF',
                  border: 'none',
                  fontWeight: 600,
                  fontSize: '0.88rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                }}
              >
                <Printer size={16} />
                Print Receipt
              </button>
              <button
                onClick={() => setSelectedReceiptForView(null)}
                style={{
                  padding: '0.65rem 1.25rem',
                  borderRadius: '8px',
                  background: '#E2E8F0',
                  color: '#334155',
                  border: 'none',
                  fontWeight: 600,
                  fontSize: '0.88rem',
                  cursor: 'pointer',
                }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 5: COMMUNICATION & ALERT PREFERENCES */}
      {showPreferencesModal && (
        <div
          id="modal-notification-preferences"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.75)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1.5rem',
          }}
        >
          <div
            style={{
              background: '#0A192E',
              border: '1px solid rgba(255, 255, 255, 0.2)',
              borderRadius: '16px',
              padding: '2rem',
              maxWidth: '620px',
              width: '100%',
              display: 'flex',
              flexDirection: 'column',
              gap: '1.25rem',
              boxShadow: '0 20px 50px rgba(0, 0, 0, 0.5)',
              maxHeight: '90vh',
              overflowY: 'auto',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ fontSize: '1.3rem', fontWeight: 800, color: '#FFFFFF', margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Bell size={20} color="var(--gold-glow)" />
                  Communication & Alert Preferences
                </h3>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.84rem', margin: '4px 0 0' }}>
                  Choose delivery channels and notifications for fee invoices, wallet updates, and receipts.
                </p>
              </div>
              <button
                onClick={() => setShowPreferencesModal(false)}
                id="btn-close-preferences-modal"
                style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', padding: '4px' }}
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSavePreferences} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {/* Channel Toggles Section */}
              <div
                style={{
                  background: 'rgba(15, 39, 68, 0.75)',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  borderRadius: '12px',
                  padding: '1.25rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1rem',
                }}
              >
                <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#FFFFFF', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <Sliders size={16} color="#5EEAD4" />
                  Delivery Channels
                </div>

                {/* Email Toggle & Address */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#FFFFFF', fontSize: '0.88rem', fontWeight: 600 }}>
                      <Mail size={16} color="#38BDF8" />
                      Email Notifications
                    </span>
                    <input
                      type="checkbox"
                      id="checkbox-pref-email"
                      checked={prefForm.emailEnabled}
                      onChange={(e) => setPrefForm({ ...prefForm, emailEnabled: e.target.checked })}
                      style={{ width: '18px', height: '18px', accentColor: '#039771', cursor: 'pointer' }}
                    />
                  </label>
                  {prefForm.emailEnabled && (
                    <input
                      type="email"
                      id="input-pref-preferred-email"
                      value={prefForm.preferredEmail || ''}
                      onChange={(e) => setPrefForm({ ...prefForm, preferredEmail: e.target.value })}
                      placeholder="Preferred email address"
                      style={{
                        padding: '0.6rem 0.85rem',
                        borderRadius: '8px',
                        background: 'rgba(255, 255, 255, 0.05)',
                        border: '1px solid rgba(255, 255, 255, 0.15)',
                        color: '#FFFFFF',
                        fontSize: '0.85rem',
                      }}
                    />
                  )}
                </div>

                {/* WhatsApp Toggle & Phone */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', borderTop: '1px solid rgba(255, 255, 255, 0.08)', paddingTop: '0.75rem' }}>
                  <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#FFFFFF', fontSize: '0.88rem', fontWeight: 600 }}>
                      <MessageSquare size={16} color="#4ADE80" />
                      Official WhatsApp Business Alerts
                    </span>
                    <input
                      type="checkbox"
                      id="checkbox-pref-whatsapp"
                      checked={prefForm.whatsappEnabled}
                      onChange={(e) => setPrefForm({ ...prefForm, whatsappEnabled: e.target.checked })}
                      style={{ width: '18px', height: '18px', accentColor: '#039771', cursor: 'pointer' }}
                    />
                  </label>
                  {prefForm.whatsappEnabled && (
                    <input
                      type="tel"
                      id="input-pref-preferred-phone"
                      value={prefForm.preferredPhone || ''}
                      onChange={(e) => setPrefForm({ ...prefForm, preferredPhone: e.target.value })}
                      placeholder="e.g. +2348031234567 or 08031234567"
                      style={{
                        padding: '0.6rem 0.85rem',
                        borderRadius: '8px',
                        background: 'rgba(255, 255, 255, 0.05)',
                        border: '1px solid rgba(255, 255, 255, 0.15)',
                        color: '#FFFFFF',
                        fontSize: '0.85rem',
                      }}
                    />
                  )}
                </div>

                {/* SMS Channel (Non-Operational in Phase 2E.4 - Future Extensibility Only) */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: '1px solid rgba(255, 255, 255, 0.08)', paddingTop: '0.75rem', opacity: 0.65 }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-muted)', fontSize: '0.88rem' }}>
                    <Send size={16} color="var(--text-muted)" />
                    Standard SMS
                    <span style={{ fontSize: '0.7rem', background: 'rgba(255, 255, 255, 0.08)', color: 'var(--text-muted)', padding: '0.15rem 0.45rem', borderRadius: '4px', border: '1px solid rgba(255, 255, 255, 0.1)' }}>
                      Non-Operational (Phase 2E.4)
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    id="checkbox-pref-sms"
                    checked={false}
                    disabled={true}
                    title="SMS delivery is non-operational in Phase 2E.4. Authorized channels are verified WhatsApp and Email."
                    style={{ width: '18px', height: '18px', accentColor: '#039771', cursor: 'not-allowed' }}
                  />
                </div>
              </div>

              {/* Notification Categories Section */}
              <div
                style={{
                  background: 'rgba(15, 39, 68, 0.75)',
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  borderRadius: '12px',
                  padding: '1.25rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.85rem',
                }}
              >
                <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#FFFFFF' }}>
                  Financial Event Categories
                </div>

                <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}>
                  <div>
                    <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#FFFFFF' }}>Payment Confirmations & Receipts</div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>Instant receipts and settlement proofs for ward invoices</div>
                  </div>
                  <input
                    type="checkbox"
                    id="checkbox-pref-payment-success"
                    checked={prefForm.notifyPaymentSuccess}
                    onChange={(e) => setPrefForm({ ...prefForm, notifyPaymentSuccess: e.target.checked })}
                    style={{ width: '18px', height: '18px', accentColor: '#039771', cursor: 'pointer' }}
                  />
                </label>

                <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}>
                  <div>
                    <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#FFFFFF' }}>Family Wallet Activity</div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>Top-up deposits, invoice deductions, and credit balance changes</div>
                  </div>
                  <input
                    type="checkbox"
                    id="checkbox-pref-wallet-activity"
                    checked={prefForm.notifyWalletActivity}
                    onChange={(e) => setPrefForm({ ...prefForm, notifyWalletActivity: e.target.checked })}
                    style={{ width: '18px', height: '18px', accentColor: '#039771', cursor: 'pointer' }}
                  />
                </label>

                <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', cursor: 'pointer' }}>
                  <div>
                    <div style={{ fontSize: '0.88rem', fontWeight: 600, color: '#FFFFFF' }}>Invoice Due Date Reminders</div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>Timely reminders before due dates and overdue notices</div>
                  </div>
                  <input
                    type="checkbox"
                    id="checkbox-pref-invoice-reminders"
                    checked={prefForm.notifyInvoiceReminders}
                    onChange={(e) => setPrefForm({ ...prefForm, notifyInvoiceReminders: e.target.checked })}
                    style={{ width: '18px', height: '18px', accentColor: '#039771', cursor: 'pointer' }}
                  />
                </label>

                {/* Marketing (locked) */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', opacity: 0.6, borderTop: '1px solid rgba(255, 255, 255, 0.08)', paddingTop: '0.75rem' }}>
                  <div>
                    <div style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Promotional / Commercial Broadcasts</div>
                    <div style={{ fontSize: '0.76rem', color: '#5EEAD4' }}>Guaranteed Zero Spam: SchoolOS strictly forbids commercial broadcasts</div>
                  </div>
                  <span style={{ fontSize: '0.75rem', fontWeight: 700, padding: '3px 8px', borderRadius: '4px', background: 'rgba(255, 255, 255, 0.1)', color: 'var(--text-secondary)' }}>
                    Disabled
                  </span>
                </div>
              </div>

              {/* Action Buttons */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => setShowPreferencesModal(false)}
                  style={{
                    padding: '0.65rem 1.25rem',
                    borderRadius: '8px',
                    background: 'rgba(255, 255, 255, 0.08)',
                    color: 'var(--text-primary)',
                    border: '1px solid rgba(255, 255, 255, 0.15)',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  id="btn-save-preferences"
                  disabled={isSavingPreferences}
                  style={{
                    padding: '0.65rem 1.5rem',
                    borderRadius: '8px',
                    background: 'linear-gradient(135deg, #039771 0%, #027A5B 100%)',
                    color: '#FFFFFF',
                    border: 'none',
                    fontWeight: 700,
                    cursor: 'pointer',
                    boxShadow: '0 4px 15px rgba(3, 151, 113, 0.3)',
                  }}
                >
                  {isSavingPreferences ? 'Saving...' : 'Save Preferences'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 6: NOTIFICATION DETAILS AUDIT VIEW */}
      {selectedNotificationForDetail && (
        <div
          id="modal-notification-detail"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.75)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1.5rem',
          }}
        >
          <div
            style={{
              background: '#0A192E',
              border: '1px solid rgba(255, 255, 255, 0.2)',
              borderRadius: '16px',
              padding: '2rem',
              maxWidth: '580px',
              width: '100%',
              display: 'flex',
              flexDirection: 'column',
              gap: '1.25rem',
              boxShadow: '0 20px 50px rgba(0, 0, 0, 0.5)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  {selectedNotificationForDetail.category} Notification
                </div>
                <h3 style={{ fontSize: '1.25rem', fontWeight: 800, color: '#FFFFFF', margin: '4px 0 0' }}>
                  {selectedNotificationForDetail.eventType.replace(/_/g, ' ')}
                </h3>
              </div>
              <button
                onClick={() => setSelectedNotificationForDetail(null)}
                id="btn-close-notification-detail"
                style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', padding: '4px' }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Audit Metadata Card */}
            <div
              style={{
                background: 'rgba(15, 39, 68, 0.8)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '10px',
                padding: '1rem',
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '0.75rem',
                fontSize: '0.82rem',
              }}
            >
              <div>
                <span style={{ color: 'var(--text-secondary)' }}>Channel:</span>{' '}
                <strong style={{ color: '#FFFFFF' }}>{selectedNotificationForDetail.channel}</strong>
              </div>
              <div>
                <span style={{ color: 'var(--text-secondary)' }}>Status:</span>{' '}
                <strong style={{ color: '#5EEAD4' }}>{selectedNotificationForDetail.status}</strong>
              </div>
              <div>
                <span style={{ color: 'var(--text-secondary)' }}>Recipient:</span>{' '}
                <span style={{ color: '#FFFFFF', fontFamily: 'monospace' }}>{selectedNotificationForDetail.recipient}</span>
              </div>
              <div>
                <span style={{ color: 'var(--text-secondary)' }}>Dispatched:</span>{' '}
                <span style={{ color: '#FFFFFF' }}>{new Date(selectedNotificationForDetail.createdAt).toLocaleDateString()}</span>
              </div>
              {selectedNotificationForDetail.providerMessageId && (
                <div style={{ gridColumn: '1 / -1' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Message ID:</span>{' '}
                  <span style={{ color: 'var(--gold-glow)', fontFamily: 'monospace', fontSize: '0.78rem' }}>
                    {selectedNotificationForDetail.providerMessageId}
                  </span>
                </div>
              )}
            </div>

            {/* Message Body Content */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Message Transcript:</div>
              <div
                style={{
                  background: 'rgba(0, 0, 0, 0.35)',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  borderRadius: '10px',
                  padding: '1rem',
                  color: '#E2E8F0',
                  fontSize: '0.86rem',
                  lineHeight: '1.5',
                  whiteSpace: 'pre-wrap',
                  maxHeight: '220px',
                  overflowY: 'auto',
                }}
              >
                {selectedNotificationForDetail.body}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
              <button
                onClick={() => setSelectedNotificationForDetail(null)}
                style={{
                  padding: '0.6rem 1.5rem',
                  borderRadius: '8px',
                  background: 'rgba(255, 255, 255, 0.1)',
                  color: '#FFFFFF',
                  border: 'none',
                  fontWeight: 600,
                  fontSize: '0.88rem',
                  cursor: 'pointer',
                }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function GuardianFinancePortalPage() {
  return (
    <Suspense
      fallback={
        <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#94A3B8' }}>
          Loading Guardian Finance Portal...
        </div>
      }
    >
      <GuardianFinancePortalContent />
    </Suspense>
  );
}
