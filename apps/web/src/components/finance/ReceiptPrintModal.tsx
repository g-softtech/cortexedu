'use client';

import React from 'react';
import { downloadAuthenticatedPdf } from '@/lib/api-client';
import { X, Printer, Building2, CheckCircle2, ShieldCheck, CreditCard, User, Calendar, Receipt, FileText, Download } from 'lucide-react';

export interface ReceiptAllocationItem {
  allocationId: string;
  invoiceId: string;
  invoiceNumber: string;
  amountApplied: number;
  invoiceTotal: number;
  invoicePaidAmount: number;
  invoiceBalanceRemaining: number;
  invoiceStatus: string;
  termName?: string;
  items?: Array<{
    description: string;
    feeType: string;
    amount: number;
  }>;
}

export interface ReceiptData {
  id: string;
  receiptNumber: string;
  receiptDate: string | Date;
  totalAmount: number;
  currency: string;
  payerName: string;
  payerRelationship?: string;
  payerPhone?: string;
  payerEmail?: string;
  channel?: string;
  transactionReference?: string;
  notes?: string;
  issuedById?: string;
  createdAt?: string | Date;
  payment?: {
    id: string;
    paymentNumber: string;
    paymentDate: string | Date;
    amount: number;
    channel?: string;
    allocatedAmount: number;
    unallocatedAmount: number;
    settlementStatus: string;
  };
  student?: {
    id: string;
    admissionNumber: string;
    firstName: string;
    lastName: string;
  } | null;
  allocations: ReceiptAllocationItem[];
  unappliedAmount: number;
  receiptCategory?: 'WALLET_TOPUP' | 'INVOICE_SETTLEMENT' | 'UNAPPLIED_PAYMENT';
  walletTopup?: {
    isWalletTopup: true;
    walletNumber: string;
    transactionNumber: string;
    reference?: string | null;
    amount: number;
    purpose: string;
  } | null;
  school?: {
    id: string;
    name: string;
    code: string;
    address?: string;
    phone?: string;
    email?: string;
  } | null;
  campus?: {
    id: string;
    name: string;
    code: string;
  } | null;
}

interface ReceiptPrintModalProps {
  receipt: ReceiptData | null;
  isOpen: boolean;
  onClose: () => void;
  pdfEndpoint?: string;
}

export function formatCurrency(amount: number, currency: string = 'NGN'): string {
  const symbol = currency === 'NGN' ? '₦' : currency + ' ';
  return `${symbol}${Number(amount || 0).toLocaleString('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatDate(dateVal?: string | Date): string {
  if (!dateVal) return 'N/A';
  const d = new Date(dateVal);
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function ReceiptPrintModal({ receipt, isOpen, onClose, pdfEndpoint }: ReceiptPrintModalProps) {
  if (!isOpen || !receipt) return null;

  const schoolName = receipt.school?.name || 'SchoolOS Institutional Academy';
  const campusName = receipt.campus?.name ? ` — ${receipt.campus.name}` : '';
  const schoolAddress = receipt.school?.address || '12 Education Avenue, Victoria Island, Lagos';
  const schoolPhone = receipt.school?.phone || '+234 1 234 5678';
  const schoolEmail = receipt.school?.email || 'bursary@schoolos.internal';

  const studentName = receipt.student
    ? `${receipt.student.firstName} ${receipt.student.lastName}`
    : 'Direct Payee / Student';
  const admissionNumber = receipt.student?.admissionNumber || 'N/A';

  const handlePrint = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  return (
    <div
      id="receipt-modal-backdrop"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 50,
        background: 'rgba(0, 0, 0, 0.85)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1.5rem',
      }}
    >
      {/* Media print style isolation */}
      <style>{`
        @media print {
          body * {
            visibility: hidden !important;
          }
          #printable-receipt-document,
          #printable-receipt-document * {
            visibility: visible !important;
          }
          #printable-receipt-document {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            margin: 0 !important;
            padding: 18mm !important;
            background: #FFFFFF !important;
            color: #000000 !important;
            box-shadow: none !important;
            border: none !important;
          }
          .receipt-no-print {
            display: none !important;
          }
        }
      `}</style>

      <div
        style={{
          background: 'var(--bg-secondary, #121826)',
          border: '1px solid var(--border-card, #232B3E)',
          borderRadius: '16px',
          width: '100%',
          maxWidth: '850px',
          maxHeight: '94vh',
          overflowY: 'auto',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
          display: 'flex',
          flexDirection: 'column',
          color: 'var(--text-primary, #FFFFFF)',
        }}
      >
        {/* Top Control Bar (Screen only) */}
        <div
          className="receipt-no-print"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '1rem 1.5rem',
            borderBottom: '1px solid var(--border-card, #232B3E)',
            background: 'var(--bg-card, #1A2234)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <Receipt className="w-5 h-5 text-emerald-400" />
            <span style={{ fontWeight: 600, fontSize: '1rem' }}>
              Official Payment Receipt Preview
            </span>
            <span
              style={{
                fontSize: '0.75rem',
                padding: '2px 8px',
                borderRadius: '6px',
                background: 'rgba(16, 185, 129, 0.15)',
                color: '#10B981',
                fontWeight: 600,
                border: '1px solid rgba(16, 185, 129, 0.3)',
              }}
            >
              CONFIRMED
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <button
              id="btn-download-receipt-pdf"
              onClick={async () => {
                try {
                  await downloadAuthenticatedPdf(
                    pdfEndpoint || `api/v1/finance/receipts/${receipt.id}/pdf`,
                    `Receipt-${receipt.receiptNumber}.pdf`
                  );
                } catch (err: any) {
                  alert('PDF Download Error: ' + (err?.message || 'Failed to generate PDF'));
                }
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.5rem 1rem',
                borderRadius: '8px',
                background: 'rgba(255, 255, 255, 0.1)',
                color: '#FFFFFF',
                fontWeight: 600,
                fontSize: '0.875rem',
                border: '1px solid rgba(255, 255, 255, 0.2)',
                cursor: 'pointer',
              }}
            >
              <Download className="w-4 h-4" />
              Download PDF
            </button>
            <button
              onClick={handlePrint}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.5rem 1rem',
                borderRadius: '8px',
                background: '#10B981',
                color: '#FFFFFF',
                fontWeight: 600,
                fontSize: '0.875rem',
                border: 'none',
                cursor: 'pointer',
                transition: 'background 0.15s ease',
              }}
            >
              <Printer className="w-4 h-4" />
              Print Receipt
            </button>
            <button
              onClick={onClose}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '36px',
                height: '36px',
                borderRadius: '8px',
                background: 'var(--bg-secondary, #121826)',
                border: '1px solid var(--border-card, #232B3E)',
                color: 'var(--text-secondary, #94A3B8)',
                cursor: 'pointer',
              }}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Receipt Body */}
        <div
          id="printable-receipt-document"
          style={{
            padding: '2rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.75rem',
            background: 'var(--bg-card, #1A2234)',
          }}
        >
          {/* Institution Header */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              borderBottom: '2px solid var(--border-card, #232B3E)',
              paddingBottom: '1.5rem',
            }}
          >
            <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
              <div
                style={{
                  width: '56px',
                  height: '56px',
                  borderRadius: '12px',
                  background: 'linear-gradient(135deg, #10B981 0%, #059669 100%)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#FFFFFF',
                }}
              >
                <Building2 className="w-7 h-7" />
              </div>
              <div>
                <h1
                  style={{
                    fontSize: '1.35rem',
                    fontWeight: 700,
                    margin: 0,
                    letterSpacing: '-0.02em',
                  }}
                >
                  {schoolName}{campusName}
                </h1>
                <p
                  style={{
                    fontSize: '0.825rem',
                    color: 'var(--text-secondary, #94A3B8)',
                    margin: '4px 0 0',
                  }}
                >
                  {schoolAddress} • {schoolPhone} • {schoolEmail}
                </p>
              </div>
            </div>

            <div style={{ textAlign: 'right' }}>
              <div
                style={{
                  display: 'inline-block',
                  background: 'rgba(16, 185, 129, 0.1)',
                  color: '#10B981',
                  border: '1px solid rgba(16, 185, 129, 0.3)',
                  padding: '4px 12px',
                  borderRadius: '6px',
                  fontWeight: 700,
                  fontSize: '0.8rem',
                  letterSpacing: '0.05em',
                  textTransform: 'uppercase',
                  marginBottom: '6px',
                }}
              >
                Official Payment Receipt
              </div>
              <div
                style={{
                  fontSize: '1.25rem',
                  fontWeight: 700,
                  fontFamily: 'monospace',
                  color: 'var(--text-primary, #FFFFFF)',
                }}
              >
                {receipt.receiptNumber}
              </div>
              <div
                style={{
                  fontSize: '0.825rem',
                  color: 'var(--text-secondary, #94A3B8)',
                  marginTop: '2px',
                }}
              >
                Date: {formatDate(receipt.receiptDate)}
              </div>
            </div>
          </div>

          {/* Student & Payment Summary Cards */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
              gap: '1.25rem',
            }}
          >
            {/* Student & Payer Card */}
            <div
              style={{
                background: 'var(--bg-secondary, #121826)',
                border: '1px solid var(--border-card, #232B3E)',
                borderRadius: '12px',
                padding: '1.25rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.5rem',
              }}
            >
              <div
                style={{
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  color: '#10B981',
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  marginBottom: '4px',
                }}
              >
                Student & Payer Particulars
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.875rem' }}>
                <span style={{ color: 'var(--text-secondary, #94A3B8)' }}>Student Name:</span>
                <span style={{ fontWeight: 600 }}>{studentName}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.875rem' }}>
                <span style={{ color: 'var(--text-secondary, #94A3B8)' }}>Admission Number:</span>
                <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>{admissionNumber}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.875rem' }}>
                <span style={{ color: 'var(--text-secondary, #94A3B8)' }}>Payer Name:</span>
                <span style={{ fontWeight: 600 }}>{receipt.payerName}</span>
              </div>
              {receipt.payerRelationship && (
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.875rem' }}>
                  <span style={{ color: 'var(--text-secondary, #94A3B8)' }}>Relationship:</span>
                  <span>{receipt.payerRelationship}</span>
                </div>
              )}
            </div>

            {/* Payment Details Card */}
            <div
              style={{
                background: 'var(--bg-secondary, #121826)',
                border: '1px solid var(--border-card, #232B3E)',
                borderRadius: '12px',
                padding: '1.25rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.5rem',
              }}
            >
              <div
                style={{
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  color: '#10B981',
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  marginBottom: '4px',
                }}
              >
                Transaction Facts
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.875rem' }}>
                <span style={{ color: 'var(--text-secondary, #94A3B8)' }}>Payment Number:</span>
                <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>
                  {receipt.payment?.paymentNumber || 'N/A'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.875rem' }}>
                <span style={{ color: 'var(--text-secondary, #94A3B8)' }}>Channel:</span>
                <span style={{ fontWeight: 600 }}>{receipt.channel || receipt.payment?.paymentNumber ? (receipt.channel || 'OFFICIAL_CHANNEL') : 'N/A'}</span>
              </div>
              {receipt.transactionReference && (
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.875rem' }}>
                  <span style={{ color: 'var(--text-secondary, #94A3B8)' }}>Reference:</span>
                  <span style={{ fontFamily: 'monospace' }}>{receipt.transactionReference}</span>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.875rem' }}>
                <span style={{ color: 'var(--text-secondary, #94A3B8)' }}>Settlement:</span>
                <span style={{ color: '#10B981', fontWeight: 700 }}>CONFIRMED & CLEARED</span>
              </div>
            </div>
          </div>

          {/* Itemized Invoices Table */}
          <div>
            <div
              style={{
                fontSize: '0.875rem',
                fontWeight: 700,
                color: 'var(--text-primary, #FFFFFF)',
                marginBottom: '0.75rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
              }}
            >
              <FileText className="w-4 h-4 text-emerald-400" />
              Itemized Invoice Allocation Breakdown
            </div>

            <div
              style={{
                border: '1px solid var(--border-card, #232B3E)',
                borderRadius: '10px',
                overflow: 'hidden',
              }}
            >
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.875rem' }}>
                <thead>
                  <tr style={{ background: 'var(--bg-secondary, #121826)', borderBottom: '1px solid var(--border-card, #232B3E)' }}>
                    <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Invoice #</th>
                    <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Academic Term</th>
                    <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'right' }}>Invoice Total</th>
                    <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'right' }}>Amount Applied</th>
                    <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'right' }}>Remaining Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {receipt.allocations && receipt.allocations.length > 0 ? (
                    receipt.allocations.map((alloc, idx) => (
                      <tr
                        key={alloc.allocationId || idx}
                        style={{
                          borderBottom:
                            idx < receipt.allocations.length - 1
                              ? '1px solid var(--border-card, #232B3E)'
                              : 'none',
                        }}
                      >
                        <td style={{ padding: '0.75rem 1rem', fontFamily: 'monospace', fontWeight: 600 }}>
                          {alloc.invoiceNumber || alloc.invoiceId}
                        </td>
                        <td style={{ padding: '0.75rem 1rem', color: 'var(--text-secondary, #94A3B8)' }}>
                          {alloc.termName || 'Current Term'}
                        </td>
                        <td style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>
                          {formatCurrency(alloc.invoiceTotal, receipt.currency)}
                        </td>
                        <td
                          style={{
                            padding: '0.75rem 1rem',
                            textAlign: 'right',
                            fontWeight: 700,
                            color: '#10B981',
                          }}
                        >
                          {formatCurrency(alloc.amountApplied, receipt.currency)}
                        </td>
                        <td style={{ padding: '0.75rem 1rem', textAlign: 'right', fontFamily: 'monospace' }}>
                          {formatCurrency(alloc.invoiceBalanceRemaining, receipt.currency)}
                        </td>
                      </tr>
                    ))
                  ) : receipt.walletTopup?.isWalletTopup && receipt.walletTopup?.walletNumber ? (
                    <tr>
                      <td
                        colSpan={5}
                        style={{
                          padding: '1.1rem 1rem',
                          textAlign: 'left',
                          color: 'var(--text-primary, #F8FAFC)',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                          <div>
                            <div style={{ fontWeight: 700, fontSize: '0.9rem', color: '#34D399' }}>
                              Family Wallet Top-Up
                            </div>
                            <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary, #94A3B8)', marginTop: '2px' }}>
                              Credited to Family Wallet Stored-Value Balance (GL 2050) &bull; Wallet {receipt.walletTopup.walletNumber} &bull; Tx {receipt.walletTopup.transactionNumber}
                            </div>
                          </div>
                          <div style={{ fontWeight: 700, color: '#34D399' }}>
                            {formatCurrency(receipt.totalAmount, receipt.currency)}
                          </div>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    <tr>
                      <td
                        colSpan={5}
                        style={{
                          padding: '1.25rem',
                          textAlign: 'center',
                          color: 'var(--text-secondary, #94A3B8)',
                          fontStyle: 'italic',
                        }}
                      >
                        Payment held entirely as unapplied credit awaiting future invoice billing.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Wallet Top-Up or Unapplied Amount Notice */}
          {receipt.allocations.length === 0 && receipt.walletTopup?.isWalletTopup && receipt.walletTopup?.walletNumber ? (
            <div
              style={{
                background: 'rgba(16, 185, 129, 0.08)',
                border: '1px solid rgba(16, 185, 129, 0.3)',
                borderRadius: '10px',
                padding: '1rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.875rem', color: '#34D399' }}>
                  Family Wallet Top-Up (GL 2050)
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary, #94A3B8)', marginTop: '2px' }}>
                  Funds credited to Family Wallet Stored-Value Balance (GL 2050) for {receipt.walletTopup.walletNumber}.
                </div>
              </div>
              <div style={{ fontSize: '1.15rem', fontWeight: 700, color: '#34D399' }}>
                {formatCurrency(receipt.totalAmount, receipt.currency)}
              </div>
            </div>
          ) : receipt.unappliedAmount > 0 && (
            <div
              style={{
                background: 'rgba(59, 130, 246, 0.08)',
                border: '1px solid rgba(59, 130, 246, 0.25)',
                borderRadius: '10px',
                padding: '1rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.875rem', color: '#60A5FA' }}>
                  Unapplied Credit Balance
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary, #94A3B8)', marginTop: '2px' }}>
                  Funds credited to Account 2020 (Unapplied Payments Clearing) and available for future invoices.
                </div>
              </div>
              <div style={{ fontSize: '1.15rem', fontWeight: 700, color: '#60A5FA' }}>
                {formatCurrency(receipt.unappliedAmount, receipt.currency)}
              </div>
            </div>
          )}

          {/* Total Amount Banner */}
          <div
            style={{
              background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.12) 0%, rgba(5, 150, 105, 0.08) 100%)',
              border: '2px solid rgba(16, 185, 129, 0.35)',
              borderRadius: '12px',
              padding: '1.25rem 1.75rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div>
              <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#10B981', textTransform: 'uppercase' }}>
                Grand Total Payment Received
              </div>
              <div style={{ fontSize: '0.825rem', color: 'var(--text-secondary, #94A3B8)', marginTop: '2px' }}>
                Cleared and audited institutional funds
              </div>
            </div>
            <div
              style={{
                fontSize: '1.75rem',
                fontWeight: 800,
                color: '#10B981',
                fontFamily: 'monospace',
                letterSpacing: '-0.02em',
              }}
            >
              {formatCurrency(receipt.totalAmount, receipt.currency)}
            </div>
          </div>

          {/* Audit Verification & Signature Footer */}
          <div
            style={{
              borderTop: '1px dashed var(--border-card, #232B3E)',
              paddingTop: '1.5rem',
              marginTop: '0.5rem',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-end',
              fontSize: '0.775rem',
              color: 'var(--text-secondary, #94A3B8)',
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', color: '#10B981', fontWeight: 600 }}>
                <ShieldCheck className="w-4 h-4" />
                VERIFIED AUDIT RECORD
              </div>
              <div style={{ marginTop: '4px' }}>
                Generated by SchoolOS Finance Vertical • Id: {receipt.id}
              </div>
              <div>
                Printed on: {new Date().toLocaleString('en-GB')}
              </div>
            </div>

            <div style={{ textAlign: 'right' }}>
              <div
                style={{
                  width: '180px',
                  borderBottom: '1px solid var(--border-card, #232B3E)',
                  marginBottom: '6px',
                }}
              />
              <div style={{ fontWeight: 600, color: 'var(--text-primary, #FFFFFF)' }}>
                Bursary Authorised Signatory
              </div>
              <div style={{ fontSize: '0.725rem' }}>
                Official Cashier Desk
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
