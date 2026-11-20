'use client';

import React from 'react';
import {
  InvoiceRecord,
  formatCurrency,
  formatDate,
} from './finance-types';
import { InvoiceStatusBadge } from './InvoiceStatusBadge';
import {
  X,
  Printer,
  Ban,
  FileSpreadsheet,
  BookOpen,
  Calendar,
  Building2,
  Clock,
  CheckCircle2,
  AlertCircle,
  FileCheck2,
  Scale,
  CreditCard,
  History,
} from 'lucide-react';

interface InvoiceDetailsDrawerProps {
  invoice: InvoiceRecord | null;
  isOpen: boolean;
  onClose: () => void;
  onPrint: (invoice: InvoiceRecord) => void;
  onVoid: (invoice: InvoiceRecord) => void;
  onRecordPayment?: (invoice: InvoiceRecord) => void;
  onReconcileHistorical?: (invoice: InvoiceRecord) => void;
}

export function InvoiceDetailsDrawer({
  invoice,
  isOpen,
  onClose,
  onPrint,
  onVoid,
  onRecordPayment,
  onReconcileHistorical,
}: InvoiceDetailsDrawerProps) {
  if (!isOpen || !invoice) return null;

  const studentName = `${invoice.student.firstName} ${invoice.student.lastName}`;
  const isVoided = invoice.status === 'VOIDED';
  const isPaidInFull = invoice.status === 'PAID' || Number(invoice.balanceRemaining) <= 0;
  const canVoid = !isVoided && !isPaidInFull;
  const canPay = !isVoided && !isPaidInFull;
  const canReconcileHistorical = !isVoided && Number(invoice.paidAmount || 0) > 0 && (invoice as any).historicalAllocationStatus !== 'RECONCILED_HISTORICAL';

  const items = invoice.items || [];
  const journal = invoice.journalEntry;
  const auditLogs = invoice.auditLogs || [];

  return (
    <div
      data-testid="invoice-details-drawer-overlay"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100vw',
        height: '100vh',
        zIndex: 50,
        background: 'rgba(0, 0, 0, 0.75)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'flex-end',
      }}
    >
      <div
        data-testid="invoice-details-drawer-container"
        style={{
          background: 'var(--bg-secondary)',
          borderLeft: '1px solid var(--border-card)',
          width: '100%',
          maxWidth: 'min(820px, 100vw)',
          height: '100vh',
          overflowY: 'auto',
          boxShadow: 'var(--shadow-card)',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '1.25rem 1.5rem',
            borderBottom: '1px solid var(--border-subtle)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            position: 'sticky',
            top: 0,
            background: 'var(--bg-secondary)',
            zIndex: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '10px',
                background: 'rgba(217, 119, 6, 0.15)',
                border: '1px solid rgba(217, 119, 6, 0.4)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--gold-glow)',
              }}
            >
              <FileSpreadsheet size={20} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <h2 style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--text-primary)', fontFamily: 'monospace' }}>
                  {invoice.invoiceNumber}
                </h2>
                <InvoiceStatusBadge status={invoice.status} />
              </div>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Official Financial Obligation & General Ledger Record
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {canPay && onRecordPayment && (
              <button
                data-testid="btn-drawer-record-payment"
                onClick={() => onRecordPayment(invoice)}
                className="btn-primary"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  padding: '0.5rem 0.85rem',
                  fontSize: '0.8rem',
                  background: '#059669',
                  borderColor: '#10B981',
                  color: '#FFFFFF',
                  fontWeight: 600,
                  borderRadius: '6px',
                }}
                title="Record cashier payment against invoice"
              >
                <CreditCard size={15} />
                <span>Record Payment</span>
              </button>
            )}

            {canReconcileHistorical && onReconcileHistorical && (
              <button
                data-testid="btn-drawer-reconcile-historical"
                onClick={() => onReconcileHistorical(invoice)}
                className="btn-secondary"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  padding: '0.5rem 0.85rem',
                  fontSize: '0.8rem',
                  color: 'var(--gold-glow)',
                  borderColor: 'rgba(217, 119, 6, 0.4)',
                  background: 'rgba(217, 119, 6, 0.1)',
                  fontWeight: 600,
                  borderRadius: '6px',
                }}
                title="Itemize legacy unallocated payments into accounting subledgers"
              >
                <History size={15} />
                <span>Reconcile Historical</span>
              </button>
            )}

            <button
              onClick={() => onPrint(invoice)}
              className="btn-secondary"
              style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', padding: '0.5rem 0.85rem', fontSize: '0.8rem' }}
              title="Print official invoice receipt"
            >
              <Printer size={15} />
              <span>Print</span>
            </button>

            {canVoid && (
              <button
                onClick={() => onVoid(invoice)}
                className="btn-secondary"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  padding: '0.5rem 0.85rem',
                  fontSize: '0.8rem',
                  color: '#F87171',
                  borderColor: 'rgba(239, 68, 68, 0.4)',
                }}
                title="Void invoice"
              >
                <Ban size={15} />
                <span>Void</span>
              </button>
            )}

            <button
              onClick={onClose}
              className="btn-secondary"
              style={{ padding: '0.45rem', borderRadius: '8px' }}
              title="Close drawer"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {/* Historical Allocation Ambiguity Banner */}
          {(invoice as any).historicalAllocationStatus === 'AMBIGUOUS_HISTORICAL' && (
            <div
              style={{
                padding: '0.85rem 1rem',
                borderRadius: '10px',
                background: 'rgba(217, 119, 6, 0.12)',
                border: '1px solid rgba(217, 119, 6, 0.5)',
                color: 'var(--gold-glow)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '1rem',
                fontSize: '0.825rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <AlertCircle size={18} style={{ flexShrink: 0 }} />
                <span>
                  <strong>Historical Allocation Ambiguity: </strong>
                  This invoice contains unitemized legacy payments across differing fee categories. Automated tuition fee recovery is locked until reconciled.
                </span>
              </div>
              {onReconcileHistorical && (
                <button
                  type="button"
                  onClick={() => onReconcileHistorical(invoice)}
                  style={{
                    padding: '0.35rem 0.75rem',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    borderRadius: '6px',
                    background: 'var(--gold-glow)',
                    color: '#000000',
                    border: 'none',
                    cursor: 'pointer',
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                  }}
                >
                  Reconcile Now
                </button>
              )}
            </div>
          )}

          {/* Historical Reconciled Banner */}
          {(invoice as any).historicalAllocationStatus === 'RECONCILED_HISTORICAL' && (
            <div
              style={{
                padding: '0.65rem 1rem',
                borderRadius: '8px',
                background: 'rgba(16, 185, 129, 0.1)',
                border: '1px solid rgba(16, 185, 129, 0.3)',
                color: '#34D399',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                fontSize: '0.8rem',
              }}
            >
              <CheckCircle2 size={16} />
              <span>Historically Reconciled: Line items and subledgers fully synchronized.</span>
            </div>
          )}
          {/* Void Notification Banner */}
          {isVoided && (
            <div
              style={{
                padding: '1rem',
                borderRadius: '10px',
                background: 'rgba(239, 68, 68, 0.12)',
                border: '1px solid #EF4444',
                color: '#FCA5A5',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.35rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700 }}>
                <Ban size={16} />
                <span>INVOICE VOIDED & REVERSED</span>
              </div>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-primary)' }}>
                <strong>Reason: </strong> {invoice.voidReason || 'Administrative cancellation'}
              </p>
              {invoice.voidedAt && (
                <div style={{ fontSize: '0.75rem', color: '#F87171' }}>
                  Voided on {formatDate(invoice.voidedAt)}
                </div>
              )}
            </div>
          )}

          {/* Replaced Invoice Banner */}
          {invoice.replacedInvoice && (
            <div
              style={{
                padding: '0.85rem 1rem',
                borderRadius: '10px',
                background: 'rgba(56, 189, 248, 0.1)',
                border: '1px solid #38BDF8',
                color: '#38BDF8',
                fontSize: '0.85rem',
              }}
            >
              <strong>Replaces Voided Invoice: </strong>
              <code style={{ fontWeight: 700 }}>{invoice.replacedInvoice.invoiceNumber}</code> (Amount: {formatCurrency(invoice.replacedInvoice.totalAmount)})
            </div>
          )}

          {/* Student Profile & Academic Context Card */}
          <div
            style={{
              background: 'var(--bg-card)',
              borderRadius: '12px',
              border: '1px solid var(--border-subtle)',
              padding: '1.25rem',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: '1rem',
            }}
          >
            <div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Student Name</div>
              <div style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: '0.15rem' }}>
                {studentName}
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                ID: {invoice.student.studentNumber}
              </div>
            </div>

            <div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Session & Term</div>
              <div style={{ fontSize: '0.95rem', fontWeight: 600, color: 'var(--text-primary)', marginTop: '0.15rem' }}>
                {invoice.academicYear?.name} &bull; {invoice.term?.name}
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                {invoice.campus?.name ? `📍 ${invoice.campus.name}` : '🌐 School-Wide'}
              </div>
            </div>

            <div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Fee Classification</div>
              <div style={{ fontSize: '0.95rem', fontWeight: 600, color: 'var(--gold-glow)', marginTop: '0.15rem' }}>
                {invoice.feeStructure?.name || 'Ad-Hoc Custom Invoice'}
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                Issued: {formatDate(invoice.issueDate || invoice.createdAt)}
              </div>
            </div>

            <div>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Payment Due Date</div>
              <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#F87171', marginTop: '0.15rem' }}>
                {formatDate(invoice.dueDate)}
              </div>
              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                Status: {invoice.status}
              </div>
            </div>
          </div>

          {/* Line Items Snapshot Table */}
          <div>
            <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '0.65rem' }}>
              Itemized Fee Breakdown ({items.length} line items)
            </h3>
            <div
              style={{
                background: 'var(--bg-card)',
                borderRadius: '12px',
                border: '1px solid var(--border-subtle)',
                overflow: 'hidden',
              }}
            >
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem', textAlign: 'left' }}>
                <thead>
                  <tr style={{ background: 'var(--bg-table-header)', color: 'var(--text-secondary)', borderBottom: '1px solid var(--border-subtle)' }}>
                    <th style={{ padding: '0.75rem 1rem' }}>Item Description</th>
                    <th style={{ padding: '0.75rem 1rem' }}>Category</th>
                    <th style={{ padding: '0.75rem 1rem' }}>Revenue Account</th>
                    <th style={{ padding: '0.75rem 1rem', textAlign: 'center' }}>Qty</th>
                    <th style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>Unit Price</th>
                    <th style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>Subtotal</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item, idx) => (
                    <tr key={idx} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                      <td style={{ padding: '0.75rem 1rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                        {item.name}
                        {item.description && (
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 400 }}>
                            {item.description}
                          </div>
                        )}
                      </td>
                      <td style={{ padding: '0.75rem 1rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                        {item.category}
                      </td>
                      <td style={{ padding: '0.75rem 1rem', fontSize: '0.8rem' }}>
                        {item.revenueAccount ? (
                          <span>
                            <code style={{ color: 'var(--gold-glow)' }}>{item.revenueAccount.code}</code> — {item.revenueAccount.name}
                          </span>
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>4000 (Default)</span>
                        )}
                      </td>
                      <td style={{ padding: '0.75rem 1rem', textAlign: 'center' }}>
                        {item.quantity || 1}
                      </td>
                      <td style={{ padding: '0.75rem 1rem', textAlign: 'right', color: 'var(--text-secondary)' }}>
                        {formatCurrency(item.unitAmount)}
                      </td>
                      <td style={{ padding: '0.75rem 1rem', textAlign: 'right', fontWeight: 600, color: 'var(--text-primary)' }}>
                        {formatCurrency(item.subtotalAmount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Financial Totals Summary Footer */}
              <div
                style={{
                  padding: '1.25rem',
                  background: 'rgba(10, 25, 46, 0.7)',
                  borderTop: '1px solid var(--border-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.5rem',
                  alignItems: 'flex-end',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', width: '280px', fontSize: '0.85rem' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Total Billed:</span>
                  <strong style={{ color: 'var(--text-primary)' }}>{formatCurrency(invoice.totalAmount)}</strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', width: '280px', fontSize: '0.85rem' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Paid to Date:</span>
                  <strong style={{ color: '#34D399' }}>{formatCurrency(invoice.paidAmount)}</strong>
                </div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    width: '280px',
                    fontSize: '1.05rem',
                    fontWeight: 800,
                    borderTop: '1px solid var(--border-subtle)',
                    paddingTop: '0.5rem',
                  }}
                >
                  <span style={{ color: 'var(--gold-glow)' }}>Outstanding Balance:</span>
                  <span style={{ color: Number(invoice.balanceRemaining) > 0 ? '#F87171' : '#34D399' }}>
                    {formatCurrency(invoice.balanceRemaining)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Balanced General Ledger Journal Entry */}
          {journal && (
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.65rem' }}>
                <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <Scale size={16} color="var(--gold-glow)" />
                  Balanced Accounting Journal Entry ({journal.entryNumber})
                </h3>
                <span
                  style={{
                    fontSize: '0.75rem',
                    padding: '2px 8px',
                    borderRadius: '9999px',
                    background: 'rgba(16, 185, 129, 0.15)',
                    border: '1px solid #10B981',
                    color: '#34D399',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.25rem',
                  }}
                >
                  <CheckCircle2 size={12} />
                  Balanced & Posted
                </span>
              </div>

              <div
                style={{
                  background: 'var(--bg-card)',
                  borderRadius: '12px',
                  border: '1px solid var(--border-subtle)',
                  overflow: 'hidden',
                }}
              >
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.825rem', textAlign: 'left' }}>
                  <thead>
                    <tr style={{ background: 'var(--bg-table-header)', color: 'var(--text-secondary)', borderBottom: '1px solid var(--border-subtle)' }}>
                      <th style={{ padding: '0.65rem 1rem' }}>Account Code & Name</th>
                      <th style={{ padding: '0.65rem 1rem' }}>Category</th>
                      <th style={{ padding: '0.65rem 1rem', textAlign: 'right' }}>Debit</th>
                      <th style={{ padding: '0.65rem 1rem', textAlign: 'right' }}>Credit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(journal.lines || []).map((line, idx) => (
                      <tr key={idx} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                        <td style={{ padding: '0.65rem 1rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                          <code style={{ color: 'var(--gold-glow)' }}>{line.account?.code}</code> — {line.account?.name}
                        </td>
                        <td style={{ padding: '0.65rem 1rem', color: 'var(--text-muted)' }}>
                          {line.account?.category}
                        </td>
                        <td style={{ padding: '0.65rem 1rem', textAlign: 'right', fontWeight: 600, color: Number(line.debit) > 0 ? '#38BDF8' : 'var(--text-muted)' }}>
                          {Number(line.debit) > 0 ? formatCurrency(line.debit) : '—'}
                        </td>
                        <td style={{ padding: '0.65rem 1rem', textAlign: 'right', fontWeight: 600, color: Number(line.credit) > 0 ? '#34D399' : 'var(--text-muted)' }}>
                          {Number(line.credit) > 0 ? formatCurrency(line.credit) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Audit Trail Section */}
          {auditLogs.length > 0 && (
            <div>
              <h3 style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <Clock size={15} />
                Audit Trail & Lifecycle Events ({auditLogs.length})
              </h3>
              <div
                style={{
                  background: 'var(--bg-card)',
                  borderRadius: '10px',
                  border: '1px solid var(--border-subtle)',
                  padding: '0.75rem 1rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.5rem',
                }}
              >
                {auditLogs.map((log, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      fontSize: '0.8rem',
                      borderBottom: idx < auditLogs.length - 1 ? '1px solid var(--border-subtle)' : 'none',
                      paddingBottom: '0.35rem',
                    }}
                  >
                    <div>
                      <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{log.action}</span>
                      <span style={{ color: 'var(--text-muted)', marginLeft: '0.5rem' }}>
                        by {log.performedBy || (log as any).performedByName || 'Charles Bursar'}
                      </span>
                    </div>
                    <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>
                      {formatDate(log.createdAt)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

