'use client';

import React from 'react';
import {
  InvoiceRecord,
  formatCurrency,
  formatDate,
} from './finance-types';
import { X, Printer, Building2, CheckCircle2, Download } from 'lucide-react';

interface InvoicePrintModalProps {
  invoice: InvoiceRecord | null;
  isOpen: boolean;
  onClose: () => void;
  school?: {
    name?: string;
    address?: string;
    phone?: string;
    email?: string;
    logoUrl?: string;
  } | null;
}

export function InvoicePrintModal({
  invoice,
  isOpen,
  onClose,
  school,
}: InvoicePrintModalProps) {
  if (!isOpen || !invoice) return null;

  const schoolName = school?.name || 'SchoolOS Institutional Academy';
  const schoolAddress = school?.address || '12 Education Avenue, Victoria Island, Lagos';
  const schoolPhone = school?.phone || '+234 1 234 5678';
  const schoolEmail = school?.email || 'bursary@schoolos.internal';
  const studentName = `${invoice.student.firstName} ${invoice.student.lastName}`;
  const items = invoice.items || [];

  const handlePrint = () => {
    if (typeof window !== 'undefined') {
      window.print();
    }
  };

  return (
    <div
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
      {/* Print-specific style rules */}
      <style>{`
        @media print {
          body * {
            visibility: hidden !important;
          }
          #printable-invoice-document,
          #printable-invoice-document * {
            visibility: visible !important;
          }
          #printable-invoice-document {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            margin: 0 !important;
            padding: 20mm !important;
            background: #FFFFFF !important;
            color: #000000 !important;
            box-shadow: none !important;
            border: none !important;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>

      <div
        style={{
          background: 'var(--bg-secondary)',
          border: '1px solid var(--border-card)',
          borderRadius: '16px',
          width: '100%',
          maxWidth: '850px',
          maxHeight: '94vh',
          overflowY: 'auto',
          boxShadow: 'var(--shadow-card)',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Modal Controls Bar (Non-Printable) */}
        <div
          className="no-print"
          style={{
            padding: '1rem 1.5rem',
            borderBottom: '1px solid var(--border-subtle)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: 'var(--bg-secondary)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Printer size={18} color="var(--gold-glow)" />
            <span style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--text-primary)' }}>
              Print Official Invoice
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <button
              id="btn-download-invoice-pdf"
              onClick={async () => {
                try {
                  const token = localStorage.getItem('schoolos_token') || sessionStorage.getItem('schoolos_token');
                  const res = await fetch(`http://localhost:3005/api/v1/finance/invoices/${invoice.id}/pdf`, {
                    headers: { Authorization: `Bearer ${token}` },
                  });
                  if (!res.ok) throw new Error('Failed to generate PDF');
                  const blob = await res.blob();
                  const url = window.URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `Invoice-${invoice.invoiceNumber}.pdf`;
                  document.body.appendChild(a);
                  a.click();
                  window.URL.revokeObjectURL(url);
                  document.body.removeChild(a);
                } catch (err: any) {
                  alert('PDF Download Error: ' + err.message);
                }
              }}
              className="btn-secondary"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.5rem 1rem',
                fontSize: '0.85rem',
                cursor: 'pointer',
              }}
            >
              <Download size={15} />
              <span>Download PDF</span>
            </button>
            <button
              id="btn-trigger-print"
              onClick={handlePrint}
              className="btn-primary"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.5rem 1rem',
                fontSize: '0.85rem',
                background: 'linear-gradient(135deg, #D97706 0%, #B45309 100%)',
              }}
            >
              <Printer size={15} />
              <span>Print Document</span>
            </button>
            <button
              onClick={onClose}
              className="btn-secondary"
              style={{ padding: '0.45rem', borderRadius: '8px' }}
              title="Close print preview"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Printable Invoice Page */}
        <div
          id="printable-invoice-document"
          style={{
            background: '#FFFFFF',
            color: '#0F172A',
            padding: '2.5rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.75rem',
            fontFamily: 'system-ui, -apple-system, sans-serif',
          }}
        >
          {/* Institution Header */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              borderBottom: '2px solid #0F172A',
              paddingBottom: '1.25rem',
            }}
          >
            <div>
              <h1 style={{ fontSize: '1.6rem', fontWeight: 900, color: '#0F172A', margin: 0, textTransform: 'uppercase', letterSpacing: '-0.02em' }}>
                {schoolName}
              </h1>
              <p style={{ margin: '0.25rem 0 0', fontSize: '0.85rem', color: '#475569' }}>
                {schoolAddress}
              </p>
              <p style={{ margin: '0.15rem 0 0', fontSize: '0.8rem', color: '#64748B' }}>
                Phone: {schoolPhone} &bull; Email: {schoolEmail}
              </p>
              {invoice.campus?.name && (
                <p style={{ margin: '0.2rem 0 0', fontSize: '0.8rem', fontWeight: 600, color: '#0D9488' }}>
                  Campus: {invoice.campus.name}
                </p>
              )}
            </div>

            <div style={{ textAlign: 'right' }}>
              <div
                style={{
                  display: 'inline-block',
                  padding: '4px 12px',
                  borderRadius: '4px',
                  background: '#0F172A',
                  color: '#FFFFFF',
                  fontWeight: 800,
                  fontSize: '0.9rem',
                  letterSpacing: '0.05em',
                  textTransform: 'uppercase',
                }}
              >
                STUDENT INVOICE
              </div>
              <div style={{ fontSize: '1.1rem', fontWeight: 800, color: '#0F172A', marginTop: '0.5rem', fontFamily: 'monospace' }}>
                {invoice.invoiceNumber}
              </div>
              <div style={{ fontSize: '0.8rem', color: '#64748B', marginTop: '0.2rem' }}>
                Issue Date: {formatDate(invoice.issueDate || invoice.createdAt)}
              </div>
              <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#DC2626', marginTop: '0.1rem' }}>
                Due Date: {formatDate(invoice.dueDate)}
              </div>
            </div>
          </div>

          {/* Bill-To Student & Session Info Grid */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1.2fr 1fr',
              gap: '1.5rem',
              background: '#F8FAFC',
              padding: '1.25rem',
              borderRadius: '8px',
              border: '1px solid #E2E8F0',
            }}
          >
            <div>
              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                BILL TO (STUDENT BENEFICIARY):
              </div>
              <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#0F172A', marginTop: '0.25rem' }}>
                {studentName}
              </div>
              <div style={{ fontSize: '0.85rem', color: '#334155', marginTop: '0.15rem' }}>
                Student ID / Matric: <strong>{invoice.student.studentNumber}</strong>
              </div>
              <div style={{ fontSize: '0.8rem', color: '#64748B', marginTop: '0.15rem' }}>
                Status: {invoice.student.status || 'Active Enrollment'}
              </div>
            </div>

            <div>
              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                BILLING TERMS & CONTEXT:
              </div>
              <div style={{ fontSize: '0.9rem', fontWeight: 600, color: '#0F172A', marginTop: '0.25rem' }}>
                Academic Session: {invoice.academicYear?.name}
              </div>
              <div style={{ fontSize: '0.85rem', color: '#334155' }}>
                Term: {invoice.term?.name}
              </div>
              <div style={{ fontSize: '0.85rem', color: '#334155' }}>
                Fee Schedule: {invoice.feeStructure?.name || 'Ad-Hoc Custom Invoice'}
              </div>
              <div style={{ fontSize: '0.85rem', color: '#334155' }}>
                Payment Status: <strong>{invoice.status}</strong>
              </div>
            </div>
          </div>

          {/* Itemized Table */}
          <table
            style={{
              width: '100%',
              borderCollapse: 'collapse',
              fontSize: '0.85rem',
              textAlign: 'left',
              marginTop: '0.5rem',
            }}
          >
            <thead>
              <tr style={{ background: '#0F172A', color: '#FFFFFF', borderBottom: '2px solid #0F172A' }}>
                <th style={{ padding: '0.65rem 0.85rem' }}>#</th>
                <th style={{ padding: '0.65rem 0.85rem' }}>Item Description</th>
                <th style={{ padding: '0.65rem 0.85rem' }}>Category</th>
                <th style={{ padding: '0.65rem 0.85rem', textAlign: 'center' }}>Qty</th>
                <th style={{ padding: '0.65rem 0.85rem', textAlign: 'right' }}>Unit Rate</th>
                <th style={{ padding: '0.65rem 0.85rem', textAlign: 'right' }}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, idx) => (
                <tr key={idx} style={{ borderBottom: '1px solid #E2E8F0' }}>
                  <td style={{ padding: '0.65rem 0.85rem', color: '#64748B' }}>{idx + 1}</td>
                  <td style={{ padding: '0.65rem 0.85rem', fontWeight: 600, color: '#0F172A' }}>
                    {item.name}
                    {item.description && (
                      <div style={{ fontSize: '0.75rem', color: '#64748B', fontWeight: 400 }}>
                        {item.description}
                      </div>
                    )}
                  </td>
                  <td style={{ padding: '0.65rem 0.85rem', color: '#475569' }}>{item.category}</td>
                  <td style={{ padding: '0.65rem 0.85rem', textAlign: 'center', color: '#334155' }}>
                    {item.quantity || 1}
                  </td>
                  <td style={{ padding: '0.65rem 0.85rem', textAlign: 'right', color: '#334155' }}>
                    {formatCurrency(item.unitAmount)}
                  </td>
                  <td style={{ padding: '0.65rem 0.85rem', textAlign: 'right', fontWeight: 700, color: '#0F172A' }}>
                    {formatCurrency(item.subtotalAmount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Financial Summary */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
            <div style={{ width: '320px', display: 'flex', flexDirection: 'column', gap: '0.4rem', fontSize: '0.9rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#475569' }}>
                <span>Subtotal:</span>
                <span>{formatCurrency(invoice.totalAmount)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#16A34A', fontWeight: 600 }}>
                <span>Total Paid to Date:</span>
                <span>{formatCurrency(invoice.paidAmount)}</span>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  borderTop: '2px solid #0F172A',
                  paddingTop: '0.5rem',
                  fontSize: '1.15rem',
                  fontWeight: 900,
                  color: '#0F172A',
                }}
              >
                <span>Balance Due:</span>
                <span style={{ color: Number(invoice.balanceRemaining) > 0 ? '#DC2626' : '#16A34A' }}>
                  {formatCurrency(invoice.balanceRemaining)}
                </span>
              </div>
            </div>
          </div>

          {/* Payment Instructions & Official Endorsement */}
          <div
            style={{
              marginTop: '1.5rem',
              borderTop: '1px solid #CBD5E1',
              paddingTop: '1.25rem',
              display: 'grid',
              gridTemplateColumns: '1.2fr 1fr',
              gap: '1.5rem',
            }}
          >
            <div style={{ fontSize: '0.8rem', color: '#475569' }}>
              <div style={{ fontWeight: 700, color: '#0F172A', marginBottom: '0.25rem' }}>
                OFFICIAL PAYMENT INSTRUCTIONS:
              </div>
              <p style={{ margin: '0.15rem 0' }}>
                1. Payments must quote invoice number <strong>{invoice.invoiceNumber}</strong> and student number <strong>{invoice.student.studentNumber}</strong>.
              </p>
              <p style={{ margin: '0.15rem 0' }}>
                2. Settle directly through authorized institutional bank channels or school bursary portal.
              </p>
              <p style={{ margin: '0.15rem 0' }}>
                3. Keep this official invoice as proof of assessed financial obligation.
              </p>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', justifyContent: 'flex-end' }}>
              <div style={{ width: '200px', borderBottom: '1px solid #0F172A', marginBottom: '0.4rem' }}></div>
              <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#0F172A' }}>
                Authorized Bursar Signature
              </div>
              <div style={{ fontSize: '0.75rem', color: '#64748B' }}>
                SchoolOS Financial Comptroller
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

