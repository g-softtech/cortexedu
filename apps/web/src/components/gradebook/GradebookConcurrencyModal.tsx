'use client';

import React from 'react';
import { AlertCircle, RefreshCw, X } from 'lucide-react';

interface GradebookConcurrencyModalProps {
  isOpen: boolean;
  onReload: () => void;
  onClose: () => void;
}

export function GradebookConcurrencyModal({
  isOpen,
  onReload,
  onClose,
}: GradebookConcurrencyModalProps) {
  if (!isOpen) return null;

  return (
    <div
      id="gradebook-concurrency-modal-backdrop"
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.75)',
        backdropFilter: 'blur(4px)',
        zIndex: 9999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
    >
      <div
        id="gradebook-concurrency-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="concurrency-modal-title"
        style={{
          backgroundColor: '#1E293B',
          borderRadius: '12px',
          border: '1px solid rgba(239, 68, 68, 0.4)',
          boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.5), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',
          maxWidth: '520px',
          width: '100%',
          padding: '1.5rem',
          color: '#F8FAFC',
          animation: 'fadeIn 0.2s ease-out',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '1rem', marginBottom: '1.25rem' }}>
          <div
            style={{
              padding: '0.6rem',
              borderRadius: '50%',
              backgroundColor: 'rgba(239, 68, 68, 0.2)',
              color: '#EF4444',
              flexShrink: 0,
            }}
          >
            <AlertCircle size={28} />
          </div>
          <div style={{ flex: 1 }}>
            <h3
              id="concurrency-modal-title"
              style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700, color: '#F1F5F9' }}
            >
              Gradebook Version Conflict
            </h3>
            <p style={{ margin: '0.5rem 0 0', fontSize: '0.875rem', color: '#94A3B8', lineHeight: 1.5 }}>
              Another user or session has updated scores or gradebook status since this page was loaded. To protect score integrity and prevent overwriting concurrent updates, your changes could not be saved with the outdated version.
            </p>
          </div>
          <button
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#64748B',
              cursor: 'pointer',
              padding: '0.25rem',
              borderRadius: '4px',
            }}
            title="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div
          style={{
            backgroundColor: 'rgba(15, 23, 42, 0.6)',
            borderRadius: '8px',
            padding: '0.85rem 1rem',
            marginBottom: '1.5rem',
            border: '1px solid rgba(255, 255, 255, 0.05)',
            fontSize: '0.8rem',
            color: '#CBD5E1',
          }}
        >
          <strong>Recommended Action:</strong> Click below to reload the latest version of the scores from the server. You can then re-apply your changes on top of the newest record.
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
          <button
            type="button"
            id="concurrency-modal-cancel-btn"
            onClick={onClose}
            style={{
              padding: '0.5rem 1rem',
              borderRadius: '6px',
              backgroundColor: 'rgba(51, 65, 85, 0.8)',
              color: '#E2E8F0',
              border: '1px solid rgba(100, 116, 139, 0.4)',
              fontSize: '0.875rem',
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            Review Locally
          </button>
          <button
            type="button"
            id="reload-latest-scores-btn"
            onClick={onReload}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.5rem 1.1rem',
              borderRadius: '6px',
              backgroundColor: '#2563EB',
              color: '#FFFFFF',
              border: 'none',
              fontSize: '0.875rem',
              fontWeight: 600,
              cursor: 'pointer',
              boxShadow: '0 2px 4px rgba(37, 99, 235, 0.3)',
            }}
          >
            <RefreshCw size={15} />
            Reload Latest Scores
          </button>
        </div>
      </div>
    </div>
  );
}
