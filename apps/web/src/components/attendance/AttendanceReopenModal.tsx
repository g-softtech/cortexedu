'use client';

import React, { useState } from 'react';
import { X, RefreshCw, AlertTriangle, ShieldAlert } from 'lucide-react';

interface AttendanceReopenModalProps {
  isOpen: boolean;
  registerDate: string;
  classNameStr: string;
  onClose: () => void;
  onConfirmReopen: (reason: string) => Promise<void>;
}

export function AttendanceReopenModal({
  isOpen,
  registerDate,
  classNameStr,
  onClose,
  onConfirmReopen,
}: AttendanceReopenModalProps) {
  const [reason, setReason] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = reason.trim();
    if (trimmed.length < 5) {
      setError('A documented administrative reason (minimum 5 characters) is required to reopen a finalized register.');
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      await onConfirmReopen(trimmed);
      setReason('');
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to reopen register.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 50,
        backgroundColor: 'rgba(0, 0, 0, 0.75)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '520px',
          background: 'var(--bg-card)',
          border: '1px solid rgba(245, 158, 11, 0.4)',
          borderRadius: '16px',
          boxShadow: 'var(--shadow-card)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '1.25rem 1.5rem',
            borderBottom: '1px solid var(--border-subtle)',
            background: 'rgba(245, 158, 11, 0.08)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <div
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '8px',
                background: 'rgba(245, 158, 11, 0.2)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#F59E0B',
              }}
            >
              <AlertTriangle size={18} />
            </div>
            <div>
              <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                Reopen Finalized Register
              </h3>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                {classNameStr} — {registerDate}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--text-muted)',
              cursor: 'pointer',
              padding: '0.25rem',
            }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Warning Callout */}
        <div style={{ padding: '1.25rem 1.5rem 0.5rem 1.5rem' }}>
          <div
            style={{
              background: 'rgba(239, 68, 68, 0.1)',
              border: '1px solid rgba(239, 68, 68, 0.3)',
              borderRadius: '10px',
              padding: '0.75rem 1rem',
              display: 'flex',
              gap: '0.6rem',
              alignItems: 'flex-start',
              color: '#FCA5A5',
              fontSize: '0.8rem',
              lineHeight: 1.4,
            }}
          >
            <ShieldAlert size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
            <div>
              <strong style={{ color: '#F87171' }}>Audit Notice:</strong> Reopening a finalized attendance register is an audited administrative action. The register will transition to <strong>REOPENED</strong> status and can be edited. This justification will be permanently written to the immutable audit log.
            </div>
          </div>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} style={{ padding: '1rem 1.5rem 1.5rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
              <label
                htmlFor="reopen-reason-input"
                style={{
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  color: 'var(--text-secondary)',
                }}
              >
                Documented Administrative Reason *
              </label>
              <span style={{ fontSize: '0.75rem', color: reason.trim().length < 5 ? '#F87171' : 'var(--text-muted)' }}>
                {reason.trim().length} / min 5 chars
              </span>
            </div>
            <textarea
              id="reopen-reason-input"
              rows={3}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (error && e.target.value.trim().length >= 5) setError(null);
              }}
              placeholder="e.g. Correcting late arrival marked as absent following guardian documentation..."
              style={{
                width: '100%',
                padding: '0.75rem',
                borderRadius: '10px',
                background: 'var(--bg-input)',
                border: error ? '1px solid #EF4444' : '1px solid var(--border-subtle)',
                color: 'var(--text-primary)',
                fontSize: '0.85rem',
                fontFamily: 'inherit',
                resize: 'vertical',
                outline: 'none',
              }}
              autoFocus
            />
            {error && (
              <p style={{ color: '#F87171', fontSize: '0.75rem', marginTop: '0.35rem' }}>
                {error}
              </p>
            )}
          </div>

          {/* Footer actions */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              style={{
                padding: '0.5rem 1rem',
                borderRadius: '8px',
                background: 'transparent',
                border: '1px solid var(--border-subtle)',
                color: 'var(--text-secondary)',
                fontSize: '0.85rem',
                cursor: 'pointer',
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={reason.trim().length < 5 || isSubmitting}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.5rem 1.25rem',
                borderRadius: '8px',
                background: reason.trim().length >= 5 ? '#D97706' : 'rgba(217, 119, 6, 0.4)',
                border: 'none',
                color: '#FFFFFF',
                fontSize: '0.85rem',
                fontWeight: 600,
                cursor: reason.trim().length >= 5 && !isSubmitting ? 'pointer' : 'not-allowed',
              }}
            >
              <RefreshCw size={14} className={isSubmitting ? 'animate-spin' : ''} />
              <span>{isSubmitting ? 'Reopening...' : 'Confirm Reopen'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

