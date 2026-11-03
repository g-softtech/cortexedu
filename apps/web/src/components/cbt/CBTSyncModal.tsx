'use client';

import React, { useState } from 'react';
import {
  X,
  Send,
  RotateCw,
  AlertTriangle,
  CheckCircle2,
  Shield,
  Loader2,
  BookOpen,
} from 'lucide-react';

export interface CBTSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (options: {
    overwriteManualOverrides: boolean;
    overrideReason?: string;
  }) => Promise<void>;
  examTitle: string;
  componentTitle: string | null;
  componentMaxScore: number | null;
  cohortName?: string;
  totalEligible?: number;
  isExistingSync: boolean;
  isAdmin: boolean;
  isSubmitting: boolean;
  error: string | null;
}

export const CBTSyncModal: React.FC<CBTSyncModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
  examTitle,
  componentTitle,
  componentMaxScore,
  cohortName,
  totalEligible,
  isExistingSync,
  isAdmin,
  isSubmitting,
  error,
}) => {
  const [overwriteManualOverrides, setOverwriteManualOverrides] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');

  if (!isOpen) return null;

  const trimmedReason = overrideReason.trim();
  const isReasonValid = !overwriteManualOverrides || trimmedReason.length >= 5;
  const canSubmit = !isSubmitting && isReasonValid;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    await onConfirm({
      overwriteManualOverrides: isAdmin && overwriteManualOverrides,
      overrideReason: isAdmin && overwriteManualOverrides ? trimmedReason : undefined,
    });
  };

  return (
    <div
      data-testid="cbt-sync-modal"
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0, 0, 0, 0.75)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1000,
        padding: '1rem',
      }}
    >
      <div
        style={{
          background: 'var(--bg-card, #1E293B)',
          border: '1px solid var(--border-subtle, rgba(148, 163, 184, 0.2))',
          borderRadius: '12px',
          width: '100%',
          maxWidth: '520px',
          maxHeight: '90vh',
          overflowY: 'auto',
          boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.5)',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '1.25rem 1.5rem',
            borderBottom: '1px solid var(--border-subtle, rgba(148, 163, 184, 0.2))',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            {isExistingSync ? (
              <RotateCw size={20} color="var(--gold-primary, #F59E0B)" />
            ) : (
              <Send size={20} color="var(--gold-primary, #F59E0B)" />
            )}
            <h2 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0, color: 'var(--text-primary, #F8FAFC)' }}>
              {isExistingSync ? 'Re-sync Scores to Gradebook' : 'Synchronize Scores to Gradebook'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            style={{
              background: 'transparent',
              border: 'none',
              color: 'var(--text-secondary, #94A3B8)',
              cursor: 'pointer',
              padding: '4px',
              borderRadius: '4px',
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Content / Form */}
        <form onSubmit={handleSubmit} style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {error && (
            <div
              data-testid="cbt-sync-modal-error"
              style={{
                background: 'var(--danger-bg, rgba(239, 68, 68, 0.15))',
                border: '1px solid var(--danger, #EF4444)',
                color: 'var(--danger-text, #FCA5A5)',
                padding: '0.75rem 1rem',
                borderRadius: '8px',
                fontSize: '0.85rem',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '0.5rem',
              }}
            >
              <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
              <div>{error}</div>
            </div>
          )}

          {/* Exam & Component Summary Card */}
          <div
            style={{
              background: 'rgba(15, 23, 42, 0.6)',
              border: '1px solid var(--border-subtle, rgba(148, 163, 184, 0.15))',
              borderRadius: '8px',
              padding: '1rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.5rem',
              fontSize: '0.85rem',
            }}
          >
            <div>
              <span style={{ color: 'var(--text-secondary, #94A3B8)' }}>Examination: </span>
              <strong style={{ color: 'var(--text-primary, #F8FAFC)' }}>{examTitle}</strong>
            </div>
            <div>
              <span style={{ color: 'var(--text-secondary, #94A3B8)' }}>Linked Component: </span>
              <strong style={{ color: 'var(--teal-accent, #2DD4BF)' }}>
                {componentTitle || 'Unlinked'} {componentMaxScore !== null ? `(Max: ${componentMaxScore} pts)` : ''}
              </strong>
            </div>
            {cohortName && (
              <div>
                <span style={{ color: 'var(--text-secondary, #94A3B8)' }}>Cohort: </span>
                <span style={{ color: 'var(--text-primary, #F8FAFC)' }}>{cohortName}</span>
              </div>
            )}
            {totalEligible !== undefined && (
              <div>
                <span style={{ color: 'var(--text-secondary, #94A3B8)' }}>Eligible Candidates: </span>
                <span style={{ color: 'var(--text-primary, #F8FAFC)' }}>{totalEligible}</span>
              </div>
            )}
          </div>

          {/* Policy Guidance Note */}
          <div
            style={{
              background: 'rgba(59, 130, 246, 0.08)',
              border: '1px solid rgba(59, 130, 246, 0.25)',
              borderRadius: '8px',
              padding: '0.85rem 1rem',
              fontSize: '0.82rem',
              color: 'var(--text-secondary, #94A3B8)',
              display: 'flex',
              alignItems: 'flex-start',
              gap: '0.6rem',
            }}
          >
            <CheckCircle2 size={16} color="#60A5FA" style={{ flexShrink: 0, marginTop: '2px' }} />
            <div>
              Scores will be scaled proportionally to the component max score and rounded using half-up precision.
              Teacher manual edits previously saved in the Gradebook are strictly preserved by default.
            </div>
          </div>

          {/* Administrative Overwrite Option (Admin only) */}
          {isAdmin && (
            <div
              style={{
                border: '1px solid rgba(245, 158, 11, 0.3)',
                background: 'rgba(245, 158, 11, 0.06)',
                borderRadius: '8px',
                padding: '1rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.75rem',
              }}
            >
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.6rem',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  color: 'var(--text-primary, #F8FAFC)',
                  cursor: isSubmitting ? 'not-allowed' : 'pointer',
                }}
              >
                <input
                  id="overwrite-overrides-checkbox"
                  data-testid="overwrite-overrides-checkbox"
                  type="checkbox"
                  checked={overwriteManualOverrides}
                  onChange={(e) => setOverwriteManualOverrides(e.target.checked)}
                  disabled={isSubmitting}
                  style={{ width: '16px', height: '16px', accentColor: 'var(--gold-primary, #F59E0B)' }}
                />
                <span style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                  <Shield size={14} color="#F59E0B" />
                  Overwrite manual teacher edits in Gradebook
                </span>
              </label>

              {overwriteManualOverrides && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', marginTop: '0.25rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <label style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-secondary, #94A3B8)' }}>
                      Administrative Justification *
                    </label>
                    <span
                      style={{
                        fontSize: '0.72rem',
                        fontWeight: 600,
                        color: trimmedReason.length >= 5 ? '#34D399' : '#F87171',
                      }}
                    >
                      {trimmedReason.length} / 5 min chars
                    </span>
                  </div>
                  <textarea
                    id="override-reason-textarea"
                    data-testid="override-reason-textarea"
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    disabled={isSubmitting}
                    rows={3}
                    placeholder="Enter reason for overwriting teacher edits (e.g., CBT score recount validated by examination committee)..."
                    className="form-control"
                    style={{
                      width: '100%',
                      fontSize: '0.82rem',
                      borderRadius: '6px',
                      padding: '0.5rem',
                      background: 'rgba(15, 23, 42, 0.8)',
                      border: trimmedReason.length > 0 && trimmedReason.length < 5
                        ? '1px solid #EF4444'
                        : '1px solid var(--border-subtle, rgba(148, 163, 184, 0.3))',
                      color: 'var(--text-primary, #F8FAFC)',
                    }}
                  />
                </div>
              )}
            </div>
          )}

          {/* Footer Controls */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              gap: '0.75rem',
              paddingTop: '0.75rem',
              borderTop: '1px solid var(--border-subtle, rgba(148, 163, 184, 0.2))',
            }}
          >
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              data-testid="cancel-sync-btn"
              className="btn-secondary"
              style={{
                padding: '0.6rem 1.25rem',
                fontSize: '0.85rem',
                cursor: isSubmitting ? 'not-allowed' : 'pointer',
              }}
            >
              Cancel
            </button>
            <button
              id="confirm-sync-btn"
              data-testid="confirm-sync-btn"
              type="submit"
              disabled={!canSubmit}
              className="btn-primary"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.6rem 1.25rem',
                fontSize: '0.85rem',
                fontWeight: 600,
                opacity: canSubmit ? 1 : 0.5,
                cursor: canSubmit ? 'pointer' : 'not-allowed',
              }}
            >
              {isSubmitting ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>Synchronizing...</span>
                </>
              ) : isExistingSync ? (
                <>
                  <RotateCw size={16} />
                  <span>Re-synchronize Scores</span>
                </>
              ) : (
                <>
                  <Send size={16} />
                  <span>Synchronize Scores</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
