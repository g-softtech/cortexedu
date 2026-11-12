'use client';

import React from 'react';
import {
  BillingRunRecord,
  formatCurrency,
  formatDate,
} from './finance-types';
import { BillingRunStatusBadge } from './BillingRunStatusBadge';
import {
  X,
  Layers,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  Clock,
  RotateCcw,
  ShieldCheck,
  Cpu,
} from 'lucide-react';

interface BillingRunDetailsModalProps {
  run: BillingRunRecord | null;
  isOpen: boolean;
  onClose: () => void;
  onRetry: (runId: string) => Promise<void>;
  retrying: boolean;
}

export function BillingRunDetailsModal({
  run,
  isOpen,
  onClose,
  onRetry,
  retrying,
}: BillingRunDetailsModalProps) {
  if (!isOpen || !run) return null;

  const canRetry = run.status === 'PARTIALLY_FAILED' || run.status === 'FAILED';
  const failureLogs = run.failureLog || [];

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
          border: '1px solid var(--border-card)',
          borderRadius: '16px',
          width: '100%',
          maxWidth: '740px',
          maxHeight: '90vh',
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
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div
              style={{
                width: '38px',
                height: '38px',
                borderRadius: '10px',
                background: 'rgba(217, 119, 6, 0.15)',
                border: '1px solid rgba(217, 119, 6, 0.4)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--gold-glow)',
              }}
            >
              <Layers size={20} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <h2 style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--text-primary)', fontFamily: 'monospace' }}>
                  {run.runNumber}
                </h2>
                <BillingRunStatusBadge status={run.status} />
              </div>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Billing Run Execution Breakdown & Worker Lease Telemetry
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

        {/* Modal Content */}
        <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Key Metrics Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '0.75rem' }}>
            <div
              style={{
                background: 'var(--bg-card)',
                padding: '0.85rem',
                borderRadius: '10px',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Eligible Students</div>
              <div style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--text-primary)', marginTop: '0.2rem' }}>
                {run.totalEligible}
              </div>
            </div>

            <div
              style={{
                background: 'var(--bg-card)',
                padding: '0.85rem',
                borderRadius: '10px',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Generated</div>
              <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#34D399', marginTop: '0.2rem' }}>
                {run.totalGenerated}
              </div>
            </div>

            <div
              style={{
                background: 'var(--bg-card)',
                padding: '0.85rem',
                borderRadius: '10px',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Skipped</div>
              <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#94A3B8', marginTop: '0.2rem' }}>
                {run.totalSkipped}
              </div>
            </div>

            <div
              style={{
                background: 'var(--bg-card)',
                padding: '0.85rem',
                borderRadius: '10px',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Failed</div>
              <div
                style={{
                  fontSize: '1.4rem',
                  fontWeight: 800,
                  color: run.totalFailed > 0 ? '#F87171' : 'var(--text-muted)',
                  marginTop: '0.2rem',
                }}
              >
                {run.totalFailed}
              </div>
            </div>

            <div
              style={{
                background: 'var(--bg-card)',
                padding: '0.85rem',
                borderRadius: '10px',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Total Invoiced</div>
              <div style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--gold-glow)', marginTop: '0.2rem' }}>
                {formatCurrency(run.totalInvoiced)}
              </div>
            </div>
          </div>

          {/* Context Details */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '0.75rem',
              background: 'var(--bg-card)',
              padding: '1rem',
              borderRadius: '10px',
              border: '1px solid var(--border-subtle)',
              fontSize: '0.85rem',
            }}
          >
            <div>
              <span style={{ color: 'var(--text-muted)' }}>Fee Structure: </span>
              <strong style={{ color: 'var(--text-primary)' }}>{run.feeStructure?.name || '—'}</strong>
            </div>
            <div>
              <span style={{ color: 'var(--text-muted)' }}>Session / Term: </span>
              <span style={{ color: 'var(--text-primary)' }}>
                {run.academicYear?.name} &bull; {run.term?.name}
              </span>
            </div>
            <div>
              <span style={{ color: 'var(--text-muted)' }}>Cohort Target: </span>
              <span style={{ color: 'var(--text-primary)' }}>
                {run.targetType.replace('_', ' ')} ({run.targetScopeId})
              </span>
            </div>
            <div>
              <span style={{ color: 'var(--text-muted)' }}>Campus: </span>
              <span style={{ color: 'var(--text-primary)' }}>
                {run.campus?.name ? `📍 ${run.campus.name}` : '🌐 School-Wide'}
              </span>
            </div>
            <div>
              <span style={{ color: 'var(--text-muted)' }}>Due Date: </span>
              <span style={{ color: 'var(--text-primary)' }}>{formatDate(run.dueDate)}</span>
            </div>
            <div>
              <span style={{ color: 'var(--text-muted)' }}>Created / Started: </span>
              <span style={{ color: 'var(--text-primary)' }}>
                {formatDate(run.startedAt || run.createdAt)}
              </span>
            </div>
          </div>

          {/* Worker Lease Telemetry */}
          <div
            style={{
              padding: '0.75rem 1rem',
              borderRadius: '8px',
              background: 'rgba(15, 23, 42, 0.6)',
              border: '1px solid var(--border-subtle)',
              fontSize: '0.785rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.5rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-secondary)' }}>
              <Cpu size={14} color="#38BDF8" />
              <span>
                Worker Token: <code style={{ color: '#38BDF8' }}>{run.leaseWorkerToken || 'COMPLETED_RELEASED'}</code>
              </span>
            </div>
            {run.leaseExpiresAt && (
              <div style={{ color: 'var(--text-muted)' }}>
                Lease Timestamp: {new Date(run.leaseExpiresAt).toISOString()}
              </div>
            )}
          </div>

          {/* Failure Logs Section */}
          <div>
            <h3
              style={{
                fontSize: '0.9rem',
                fontWeight: 700,
                color: run.totalFailed > 0 ? '#F87171' : 'var(--text-primary)',
                marginBottom: '0.5rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
              }}
            >
              {run.totalFailed > 0 ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} color="#34D399" />}
              Failure Logs & Exception Records ({failureLogs.length})
            </h3>

            {failureLogs.length === 0 ? (
              <div
                style={{
                  padding: '1.25rem',
                  borderRadius: '8px',
                  background: 'rgba(16, 185, 129, 0.08)',
                  border: '1px solid rgba(16, 185, 129, 0.2)',
                  color: '#34D399',
                  fontSize: '0.825rem',
                  textAlign: 'center',
                }}
              >
                No failure records encountered. All eligible students processed cleanly without database or ledger exceptions.
              </div>
            ) : (
              <div
                style={{
                  maxHeight: '220px',
                  overflowY: 'auto',
                  borderRadius: '8px',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem', textAlign: 'left' }}>
                  <thead>
                    <tr style={{ background: 'var(--bg-table-header)', color: 'var(--text-secondary)' }}>
                      <th style={{ padding: '0.5rem 0.75rem' }}>Student ID</th>
                      <th style={{ padding: '0.5rem 0.75rem' }}>Student Name</th>
                      <th style={{ padding: '0.5rem 0.75rem' }}>Error / Cause</th>
                      <th style={{ padding: '0.5rem 0.75rem' }}>Logged At</th>
                    </tr>
                  </thead>
                  <tbody>
                    {failureLogs.map((log, idx) => (
                      <tr key={idx} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                        <td style={{ padding: '0.5rem 0.75rem', fontFamily: 'monospace', color: 'var(--text-muted)' }}>
                          {log.studentId}
                        </td>
                        <td style={{ padding: '0.5rem 0.75rem', color: 'var(--text-primary)', fontWeight: 600 }}>
                          {log.studentName || '—'}
                        </td>
                        <td style={{ padding: '0.5rem 0.75rem', color: '#F87171' }}>
                          {log.error}
                        </td>
                        <td style={{ padding: '0.5rem 0.75rem', color: 'var(--text-muted)' }}>
                          {formatDate(log.timestamp)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Footer Actions */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              borderTop: '1px solid var(--border-subtle)',
              paddingTop: '1.25rem',
              marginTop: '0.5rem',
            }}
          >
            <div>
              {canRetry && (
                <button
                  id="btn-modal-retry-run"
                  onClick={() => onRetry(run.id)}
                  disabled={retrying}
                  className="btn-primary"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    padding: '0.65rem 1.25rem',
                    background: 'linear-gradient(135deg, #F59E0B 0%, #D97706 100%)',
                    opacity: retrying ? 0.6 : 1,
                  }}
                >
                  <RotateCcw size={16} className={retrying ? 'animate-spin' : ''} />
                  <span>{retrying ? 'Retrying Failed Records...' : 'Retry Failed Students'}</span>
                </button>
              )}
            </div>

            <button
              onClick={onClose}
              className="btn-secondary"
              style={{ padding: '0.65rem 1.25rem' }}
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

