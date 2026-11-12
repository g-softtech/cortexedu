'use client';

import React from 'react';
import {
  BillingRunRecord,
  formatCurrency,
  formatDate,
} from './finance-types';
import { BillingRunStatusBadge } from './BillingRunStatusBadge';
import {
  Filter,
  Eye,
  RotateCcw,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Layers,
  AlertTriangle,
} from 'lucide-react';

interface BillingRunsTableProps {
  runs: BillingRunRecord[];
  totalCount: number;
  loading: boolean;
  selectedStatus: string;
  onStatusChange: (status: string) => void;
  selectedCampusId: string;
  onCampusChange: (campusId: string) => void;
  campuses: Array<{ id: string; name: string }>;
  page: number;
  limit: number;
  onPageChange: (newPage: number) => void;
  onLimitChange: (newLimit: number) => void;
  onRefresh: () => void;
  onSelectRun: (run: BillingRunRecord) => void;
  onRetryRun: (run: BillingRunRecord) => void;
  retryingRunId?: string | null;
}

export function BillingRunsTable({
  runs,
  totalCount,
  loading,
  selectedStatus,
  onStatusChange,
  selectedCampusId,
  onCampusChange,
  campuses,
  page,
  limit,
  onPageChange,
  onLimitChange,
  onRefresh,
  onSelectRun,
  onRetryRun,
  retryingRunId,
}: BillingRunsTableProps) {
  const totalPages = Math.ceil(totalCount / limit) || 1;
  const startItem = totalCount === 0 ? 0 : (page - 1) * limit + 1;
  const endItem = Math.min(page * limit, totalCount);

  function formatScope(run: BillingRunRecord) {
    switch (run.targetType) {
      case 'SCHOOL_WIDE':
        return '🌐 School-Wide Cohort';
      case 'CAMPUS':
        return `📍 Campus: ${run.campus?.name || run.targetScopeId}`;
      case 'CLASS':
        return `🏫 Class Cohort`;
      case 'CLASS_ARM':
        return `👥 Class Arm Cohort`;
      default:
        return run.targetScopeId;
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {/* Filter Toolbar */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.75rem',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: 'var(--bg-card)',
          padding: '1rem',
          borderRadius: '12px',
          border: '1px solid var(--border-subtle)',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
          {/* Status Filter */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Filter size={14} color="var(--text-muted)" />
            <select
              id="billing-run-status-filter"
              value={selectedStatus}
              onChange={(e) => onStatusChange(e.target.value)}
              className="input-field"
              style={{ padding: '0.55rem 0.75rem', fontSize: '0.85rem' }}
            >
              <option value="ALL">All Run Statuses</option>
              <option value="COMPLETED">Completed</option>
              <option value="PROCESSING">Processing</option>
              <option value="PARTIALLY_FAILED">Partially Failed</option>
              <option value="FAILED">Failed</option>
              <option value="PENDING">Pending</option>
            </select>
          </div>

          {/* Campus Filter */}
          <select
            id="billing-run-campus-filter"
            value={selectedCampusId}
            onChange={(e) => onCampusChange(e.target.value)}
            className="input-field"
            style={{ padding: '0.55rem 0.75rem', fontSize: '0.85rem' }}
          >
            <option value="ALL">All Campuses</option>
            {campuses.map((c) => (
              <option key={c.id} value={c.id}>
                📍 {c.name}
              </option>
            ))}
          </select>
        </div>

        {/* Refresh Button */}
        <button
          id="btn-refresh-billing-runs"
          onClick={onRefresh}
          className="btn-secondary"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
            padding: '0.55rem 0.85rem',
            fontSize: '0.825rem',
          }}
          title="Refresh billing runs"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Table Container */}
      <div
        style={{
          background: 'var(--bg-card)',
          borderRadius: '12px',
          border: '1px solid var(--border-subtle)',
          overflow: 'hidden',
        }}
      >
        <div style={{ overflowX: 'auto' }}>
          <table
            id="billing-runs-data-table"
            style={{
              width: '100%',
              borderCollapse: 'collapse',
              textAlign: 'left',
              fontSize: '0.875rem',
            }}
          >
            <thead>
              <tr
                style={{
                  background: 'var(--bg-table-header)',
                  borderBottom: '1px solid var(--border-subtle)',
                  color: 'var(--text-secondary)',
                  fontWeight: 600,
                }}
              >
                <th style={{ padding: '0.85rem 1rem' }}>Run Number</th>
                <th style={{ padding: '0.85rem 1rem' }}>Scope / Cohort</th>
                <th style={{ padding: '0.85rem 1rem' }}>Fee Structure</th>
                <th style={{ padding: '0.85rem 1rem' }}>Progress (Gen / Elig)</th>
                <th style={{ padding: '0.85rem 1rem' }}>Invoiced Sum</th>
                <th style={{ padding: '0.85rem 1rem' }}>Status</th>
                <th style={{ padding: '0.85rem 1rem' }}>Started At</th>
                <th style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
                    Loading billing runs...
                  </td>
                </tr>
              ) : runs.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ padding: '3.5rem 1rem', textAlign: 'center' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem' }}>
                      <Layers size={36} color="var(--text-muted)" />
                      <p style={{ color: 'var(--text-primary)', fontWeight: 600 }}>No billing runs found</p>
                      <p style={{ color: 'var(--text-muted)', fontSize: '0.825rem', maxWidth: '360px' }}>
                        No batch billing runs have been initiated yet. Click &quot;New Billing Run&quot; to execute cohort generation.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                runs.map((run) => {
                  const eligible = run.totalEligible || 0;
                  const generated = run.totalGenerated || 0;
                  const failed = run.totalFailed || 0;
                  const skipped = run.totalSkipped || 0;
                  const pct = eligible > 0 ? Math.min(100, Math.round((generated / eligible) * 100)) : 0;
                  const canRetry = run.status === 'PARTIALLY_FAILED' || run.status === 'FAILED';
                  const isRetrying = retryingRunId === run.id;

                  return (
                    <tr
                      key={run.id}
                      data-testid={`billing-run-row-${run.id}`}
                      style={{
                        borderBottom: '1px solid var(--border-subtle)',
                        transition: 'background 0.15s ease',
                      }}
                      className="table-row-hover"
                    >
                      {/* Run Number */}
                      <td style={{ padding: '0.85rem 1rem' }}>
                        <button
                          onClick={() => onSelectRun(run)}
                          style={{
                            background: 'none',
                            border: 'none',
                            cursor: 'pointer',
                            color: 'var(--gold-glow)',
                            fontWeight: 700,
                            fontFamily: 'monospace',
                            textAlign: 'left',
                            padding: 0,
                          }}
                        >
                          {run.runNumber}
                        </button>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                          {run.term?.name || '—'}
                        </div>
                      </td>

                      {/* Scope / Cohort */}
                      <td style={{ padding: '0.85rem 1rem' }}>
                        <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{formatScope(run)}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                          {run.campus?.name ? `📍 ${run.campus.name}` : 'School-Wide'}
                        </div>
                      </td>

                      {/* Fee Structure */}
                      <td style={{ padding: '0.85rem 1rem' }}>
                        <div style={{ color: 'var(--text-primary)', fontWeight: 500 }}>
                          {run.feeStructure?.name || '—'}
                        </div>
                      </td>

                      {/* Progress */}
                      <td style={{ padding: '0.85rem 1rem', minWidth: '160px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', marginBottom: '4px' }}>
                          <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                            {generated} / {eligible}
                          </span>
                          <span style={{ color: 'var(--text-muted)' }}>{pct}%</span>
                        </div>
                        {/* Progress Bar */}
                        <div
                          style={{
                            height: '6px',
                            background: 'rgba(255, 255, 255, 0.08)',
                            borderRadius: '3px',
                            overflow: 'hidden',
                          }}
                        >
                          <div
                            style={{
                              height: '100%',
                              width: `${pct}%`,
                              background:
                                failed > 0
                                  ? 'linear-gradient(90deg, #F59E0B 0%, #EF4444 100%)'
                                  : 'linear-gradient(90deg, #10B981 0%, #0D9488 100%)',
                              borderRadius: '3px',
                              transition: 'width 0.3s ease',
                            }}
                          />
                        </div>
                        {failed > 0 && (
                          <div style={{ fontSize: '0.7rem', color: '#F87171', marginTop: '2px' }}>
                            {failed} failed record(s)
                          </div>
                        )}
                      </td>

                      {/* Invoiced Sum */}
                      <td style={{ padding: '0.85rem 1rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                        {formatCurrency(run.totalInvoiced)}
                      </td>

                      {/* Status */}
                      <td style={{ padding: '0.85rem 1rem' }}>
                        <BillingRunStatusBadge status={run.status} />
                      </td>

                      {/* Started At */}
                      <td style={{ padding: '0.85rem 1rem', fontSize: '0.825rem', color: 'var(--text-secondary)' }}>
                        {formatDate(run.startedAt || run.createdAt)}
                      </td>

                      {/* Actions */}
                      <td style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: '0.4rem', alignItems: 'center' }}>
                          <button
                            data-testid={`btn-view-run-${run.id}`}
                            onClick={() => onSelectRun(run)}
                            className="btn-secondary"
                            style={{ padding: '0.4rem 0.6rem', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}
                            title="View run execution details and failure logs"
                          >
                            <Eye size={13} />
                            <span>Details</span>
                          </button>
                          {canRetry && (
                            <button
                              data-testid={`btn-retry-run-${run.id}`}
                              onClick={() => onRetryRun(run)}
                              disabled={isRetrying}
                              className="btn-secondary"
                              style={{
                                padding: '0.4rem 0.6rem',
                                fontSize: '0.75rem',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.25rem',
                                color: '#FBBF24',
                                borderColor: 'rgba(245, 158, 11, 0.4)',
                              }}
                              title="Retry failed student invoices"
                            >
                              <RotateCcw size={13} className={isRetrying ? 'animate-spin' : ''} />
                              <span>{isRetrying ? 'Retrying...' : 'Retry'}</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0.85rem 1rem',
            borderTop: '1px solid var(--border-subtle)',
            flexWrap: 'wrap',
            gap: '0.75rem',
            fontSize: '0.825rem',
            color: 'var(--text-secondary)',
          }}
        >
          <div>
            Showing <strong style={{ color: 'var(--text-primary)' }}>{startItem}</strong> to{' '}
            <strong style={{ color: 'var(--text-primary)' }}>{endItem}</strong> of{' '}
            <strong style={{ color: 'var(--text-primary)' }}>{totalCount}</strong> runs
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <span>Rows per page:</span>
              <select
                value={limit}
                onChange={(e) => onLimitChange(Number(e.target.value))}
                className="input-field"
                style={{ padding: '0.25rem 0.5rem', fontSize: '0.8rem' }}
              >
                <option value={10}>10</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
              </select>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <button
                id="btn-prev-runs-page"
                onClick={() => onPageChange(page - 1)}
                disabled={page <= 1}
                className="btn-secondary"
                style={{ padding: '0.35rem 0.6rem', opacity: page <= 1 ? 0.4 : 1 }}
              >
                <ChevronLeft size={14} />
              </button>
              <span>
                Page {page} of {totalPages}
              </span>
              <button
                id="btn-next-runs-page"
                onClick={() => onPageChange(page + 1)}
                disabled={page >= totalPages}
                className="btn-secondary"
                style={{ padding: '0.35rem 0.6rem', opacity: page >= totalPages ? 0.4 : 1 }}
              >
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

