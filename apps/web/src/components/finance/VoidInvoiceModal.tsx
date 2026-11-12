'use client';

import React, { useState, useEffect } from 'react';
import {
  InvoiceRecord,
  formatCurrency,
} from './finance-types';
import { X, Ban, AlertTriangle, AlertCircle } from 'lucide-react';

interface VoidInvoiceModalProps {
  invoice: InvoiceRecord | null;
  isOpen: boolean;
  onClose: () => void;
  onConfirmVoid: (invoiceId: string, reason: string) => Promise<void>;
  submitting: boolean;
}

export function VoidInvoiceModal({
  invoice,
  isOpen,
  onClose,
  onConfirmVoid,
  submitting,
}: VoidInvoiceModalProps) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setReason('');
      setError(null);
    }
  }, [isOpen]);

  if (!isOpen || !invoice) return null;

  const studentName = `${invoice.student.firstName} ${invoice.student.lastName}`;
  const hasPayments = Number(invoice.paidAmount) > 0;
  const isLengthValid = reason.trim().length >= 10;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isLengthValid) {
      setError('Audit void reason must be at least 10 characters long.');
      return;
    }

    try {
      await onConfirmVoid(invoice.id, reason.trim());
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to void invoice.');
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 50,
        background: 'rgba(0, 0, 0, 0.75)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1.5rem',
      }}
    >
      <div
        style={{
          background: 'var(--bg-secondary)',
          border: '1px solid rgba(239, 68, 68, 0.4)',
          borderRadius: '16px',
          width: '100%',
          maxWidth: '540px',
          boxShadow: '0 20px 40px -15px rgba(239, 68, 68, 0.2)',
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
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div
              style={{
                width: '38px',
                height: '38px',
                borderRadius: '10px',
                background: 'rgba(239, 68, 68, 0.15)',
                border: '1px solid #EF4444',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#F87171',
              }}
            >
              <Ban size={20} />
            </div>
            <div>
              <h2 style={{ fontSize: '1.2rem', fontWeight: 800, color: '#F87171' }}>
                Void Official Invoice
              </h2>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Irreversible financial cancellation & journal reversal
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="btn-secondary"
            style={{ padding: '0.4rem', borderRadius: '8px' }}
            title="Close modal"
          >
            <X size={18} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {error && (
            <div
              style={{
                padding: '0.75rem 1rem',
                borderRadius: '8px',
                background: 'rgba(239, 68, 68, 0.15)',
                border: '1px solid #EF4444',
                color: '#F87171',
                fontSize: '0.85rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
              }}
            >
              <AlertCircle size={16} />
              <span>{error}</span>
            </div>
          )}

          {/* Invoice Summary Card */}
          <div
            style={{
              padding: '1rem',
              borderRadius: '10px',
              background: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.4rem',
              fontSize: '0.85rem',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-muted)' }}>Invoice Number:</span>
              <strong style={{ color: 'var(--text-primary)', fontFamily: 'monospace' }}>
                {invoice.invoiceNumber}
              </strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-muted)' }}>Student Beneficiary:</span>
              <strong style={{ color: 'var(--text-primary)' }}>{studentName}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-muted)' }}>Total Amount:</span>
              <strong style={{ color: 'var(--gold-glow)' }}>{formatCurrency(invoice.totalAmount)}</strong>
            </div>
            {hasPayments && (
              <div style={{ display: 'flex', justifyContent: 'space-between', color: '#FBBF24' }}>
                <span>Paid to Date:</span>
                <strong>{formatCurrency(invoice.paidAmount)}</strong>
              </div>
            )}
          </div>

          {/* Warning Banner */}
          <div
            style={{
              padding: '0.85rem 1rem',
              borderRadius: '8px',
              background: 'rgba(245, 158, 11, 0.1)',
              border: '1px solid rgba(245, 158, 11, 0.3)',
              color: '#FBBF24',
              fontSize: '0.825rem',
              display: 'flex',
              alignItems: 'flex-start',
              gap: '0.5rem',
            }}
          >
            <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
            <div>
              Voiding cancels the outstanding debtor obligation and records an audit log entry.
              {hasPayments && (
                <div style={{ marginTop: '0.25rem', color: '#F87171', fontWeight: 600 }}>
                  ⚠️ This invoice has recorded payments ({formatCurrency(invoice.paidAmount)}). Paid invoices cannot be voided directly.
                </div>
              )}
            </div>
          </div>

          {/* Audit Reason Text Area */}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
              <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                Mandatory Audit Void Reason *
              </label>
              <span
                style={{
                  fontSize: '0.75rem',
                  color: isLengthValid ? '#34D399' : 'var(--text-muted)',
                  fontWeight: 600,
                }}
              >
                {reason.length} / 10 characters minimum
              </span>
            </div>
            <textarea
              id="void-reason-input"
              rows={3}
              placeholder="Provide explicit operational/accounting justification for voiding this invoice..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="input-field"
              style={{
                width: '100%',
                padding: '0.65rem 0.75rem',
                fontSize: '0.85rem',
                resize: 'vertical',
              }}
              required
            />
          </div>

          {/* Action Buttons */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              gap: '0.75rem',
              borderTop: '1px solid var(--border-subtle)',
              paddingTop: '1.25rem',
            }}
          >
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="btn-secondary"
              style={{ padding: '0.65rem 1.25rem' }}
            >
              Cancel
            </button>
            <button
              id="btn-confirm-void-invoice"
              type="submit"
              disabled={submitting || !isLengthValid || hasPayments}
              className="btn-primary"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.65rem 1.5rem',
                background: 'linear-gradient(135deg, #EF4444 0%, #DC2626 100%)',
                opacity: submitting || !isLengthValid || hasPayments ? 0.5 : 1,
                cursor: submitting || !isLengthValid || hasPayments ? 'not-allowed' : 'pointer',
              }}
            >
              <Ban size={16} />
              <span>{submitting ? 'Voiding Invoice...' : 'Confirm Void Invoice'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

