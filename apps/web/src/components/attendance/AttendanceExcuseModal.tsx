'use client';

import React, { useState, useEffect } from 'react';
import { X, Check, AlertCircle, FileText } from 'lucide-react';

interface AttendanceExcuseModalProps {
  isOpen: boolean;
  studentName: string;
  initialReason: string;
  onClose: () => void;
  onSave: (reason: string) => void;
}

const COMMON_REASONS = [
  'Medical Illness / Doctor Visit',
  'Dental Appointment',
  'Family Emergency',
  'Bereavement / Funeral',
  'Official School Event / Competition',
  'Religious Observance',
  'Authorized Leave of Absence',
];

export function AttendanceExcuseModal({
  isOpen,
  studentName,
  initialReason,
  onClose,
  onSave,
}: AttendanceExcuseModalProps) {
  const [reason, setReason] = useState<string>(initialReason || '');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setReason(initialReason || '');
      setError(null);
    }
  }, [isOpen, initialReason]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = reason.trim();
    if (trimmed.length < 3) {
      setError('Excuse reason must be at least 3 characters long.');
      return;
    }
    onSave(trimmed);
  };

  const handleSelectPreset = (preset: string) => {
    setReason(preset);
    setError(null);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 50,
        backgroundColor: 'rgba(0, 0, 0, 0.7)',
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
          border: '1px solid var(--border-card)',
          borderRadius: '16px',
          boxShadow: 'var(--shadow-card)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          animation: 'fadeIn 0.15s ease-out',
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
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '8px',
                background: 'rgba(59, 130, 246, 0.2)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#60A5FA',
              }}
            >
              <FileText size={18} />
            </div>
            <div>
              <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                Excused Absence Reason
              </h3>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                For {studentName}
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
              borderRadius: '6px',
            }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
          <div>
            <label
              style={{
                display: 'block',
                fontSize: '0.8rem',
                fontWeight: 600,
                color: 'var(--text-secondary)',
                marginBottom: '0.5rem',
              }}
            >
              Quick Presets
            </label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
              {COMMON_REASONS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => handleSelectPreset(preset)}
                  style={{
                    background: reason === preset ? 'rgba(59, 130, 246, 0.25)' : 'var(--bg-input)',
                    color: reason === preset ? '#93C5FD' : 'var(--text-secondary)',
                    border: reason === preset ? '1px solid rgba(59, 130, 246, 0.5)' : '1px solid var(--border-subtle)',
                    borderRadius: '8px',
                    padding: '0.35rem 0.65rem',
                    fontSize: '0.75rem',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                  }}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
              <label
                htmlFor="excuse-reason-input"
                style={{
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  color: 'var(--text-secondary)',
                }}
              >
                Documented Excuse Detail *
              </label>
              <span style={{ fontSize: '0.75rem', color: reason.trim().length < 3 ? '#F87171' : 'var(--text-muted)' }}>
                {reason.trim().length} / min 3 chars
              </span>
            </div>
            <textarea
              id="excuse-reason-input"
              rows={3}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (error && e.target.value.trim().length >= 3) setError(null);
              }}
              placeholder="Provide a documented reason (e.g. Doctor's note received, hospital admission)..."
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
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#F87171', fontSize: '0.75rem', marginTop: '0.35rem' }}>
                <AlertCircle size={13} />
                <span>{error}</span>
              </div>
            )}
          </div>

          {/* Footer actions */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
            <button
              type="button"
              onClick={onClose}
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
              disabled={reason.trim().length < 3}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.5rem 1.25rem',
                borderRadius: '8px',
                background: reason.trim().length >= 3 ? '#2563EB' : 'rgba(37, 99, 235, 0.4)',
                border: 'none',
                color: '#FFFFFF',
                fontSize: '0.85rem',
                fontWeight: 600,
                cursor: reason.trim().length >= 3 ? 'pointer' : 'not-allowed',
                boxShadow: reason.trim().length >= 3 ? '0 4px 12px rgba(37, 99, 235, 0.3)' : 'none',
              }}
            >
              <Check size={16} />
              <span>Confirm Reason</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

