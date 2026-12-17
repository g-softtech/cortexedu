'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { apiFetch } from '@/lib/api-client';
import { formatDate } from './finance-types';
import {
  X,
  Calendar,
  Plus,
  Lock,
  Unlock,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  RefreshCw,
} from 'lucide-react';

export interface AccountingPeriodRecord {
  id: string;
  schoolId: string;
  academicYearId: string;
  name: string;
  startDate: string;
  endDate: string;
  status: 'OPEN' | 'CLOSED';
  closedAt?: string | null;
  closedByUserId?: string | null;
  academicYear?: {
    id: string;
    name: string;
    code?: string | null;
  } | null;
}

interface AccountingPeriodsModalProps {
  isOpen: boolean;
  onClose: () => void;
  schoolId: string;
  schoolName?: string;
  academicYears: any[];
  onPeriodsChanged?: () => void;
}

export function AccountingPeriodsModal({
  isOpen,
  onClose,
  schoolId,
  schoolName,
  academicYears,
  onPeriodsChanged,
}: AccountingPeriodsModalProps) {
  const [periods, setPeriods] = useState<AccountingPeriodRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Create form state
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [reviewingCreate, setReviewingCreate] = useState(false);
  const [academicYearId, setAcademicYearId] = useState('');
  const [name, setName] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Controlled Close / Reopen confirmation state
  const [pendingAction, setPendingAction] = useState<{
    type: 'CLOSE' | 'REOPEN';
    period: AccountingPeriodRecord;
  } | null>(null);

  const fetchPeriods = useCallback(async () => {
    if (!schoolId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<AccountingPeriodRecord[]>(
        `api/v1/finance/periods?schoolId=${schoolId}`
      );
      setPeriods(res.data || []);
    } catch (err: any) {
      setError(err.message || 'Failed to load accounting periods.');
    } finally {
      setLoading(false);
    }
  }, [schoolId]);

  useEffect(() => {
    if (isOpen && schoolId) {
      fetchPeriods();
      setSuccessMessage(null);
      setError(null);
      setPendingAction(null);
      setReviewingCreate(false);
    }
  }, [isOpen, schoolId, fetchPeriods]);

  // Preselect current academic year when opening create form
  useEffect(() => {
    if (academicYears.length > 0 && !academicYearId) {
      const current = academicYears.find((y: any) => y.isCurrent) || academicYears[0];
      if (current) {
        setAcademicYearId(current.id);
      }
    }
  }, [academicYears, academicYearId]);

  const selectedAcademicYear = academicYears.find((y: any) => y.id === academicYearId);

  const handleReviewCreate = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!academicYearId) {
      setError('Please select an Academic Year.');
      return;
    }
    if (!name.trim()) {
      setError('Please enter an Accounting Period name.');
      return;
    }
    if (!startDate || !endDate) {
      setError('Please provide both Start Date and End Date.');
      return;
    }
    if (new Date(startDate) >= new Date(endDate)) {
      setError('End Date must be strictly after Start Date.');
      return;
    }

    setReviewingCreate(true);
  };

  const handleConfirmCreate = async () => {
    setSubmitting(true);
    setError(null);
    setSuccessMessage(null);
    try {
      const res = await apiFetch<AccountingPeriodRecord>('api/v1/finance/periods', {
        method: 'POST',
        body: JSON.stringify({
          schoolId,
          academicYearId,
          name: name.trim(),
          startDate,
          endDate,
        }),
      });
      setSuccessMessage(
        `Accounting period "${res.data?.name || name.trim()}" created and is now OPEN.`
      );
      setShowCreateForm(false);
      setReviewingCreate(false);
      setName('');
      setStartDate('');
      setEndDate('');
      await fetchPeriods();
      onPeriodsChanged?.();
    } catch (err: any) {
      setError(err.message || 'Failed to create accounting period.');
      setReviewingCreate(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmStatusAction = async () => {
    if (!pendingAction) return;
    setSubmitting(true);
    setError(null);
    setSuccessMessage(null);

    const { type, period } = pendingAction;
    const endpoint =
      type === 'CLOSE'
        ? `api/v1/finance/periods/${period.id}/close`
        : `api/v1/finance/periods/${period.id}/reopen`;

    try {
      await apiFetch(endpoint, {
        method: 'POST',
        body: JSON.stringify({ schoolId }),
      });
      setSuccessMessage(
        type === 'CLOSE'
          ? `Period "${period.name}" is now CLOSED.`
          : `Period "${period.name}" has been reopened and is now OPEN.`
      );
      setPendingAction(null);
      await fetchPeriods();
      onPeriodsChanged?.();
    } catch (err: any) {
      setError(err.message || `Failed to ${type.toLowerCase()} accounting period.`);
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  const openCount = periods.filter((p) => p.status === 'OPEN').length;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 60,
        background: 'rgba(0, 0, 0, 0.78)',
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
          maxWidth: '760px',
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
                width: '40px',
                height: '40px',
                borderRadius: '10px',
                background: 'rgba(16, 185, 129, 0.14)',
                border: '1px solid rgba(16, 185, 129, 0.35)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#34D399',
              }}
            >
              <Calendar size={20} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <h2 style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                  Accounting Periods Management
                </h2>
                <span
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    padding: '0.18rem 0.55rem',
                    borderRadius: '999px',
                    background: openCount > 0 ? 'rgba(16, 185, 129, 0.16)' : 'rgba(239, 68, 68, 0.16)',
                    color: openCount > 0 ? '#34D399' : '#F87171',
                    border: `1px solid ${openCount > 0 ? 'rgba(16, 185, 129, 0.4)' : 'rgba(239, 68, 68, 0.4)'}`,
                  }}
                >
                  {openCount > 0 ? `${openCount} OPEN` : 'NO OPEN PERIOD'}
                </span>
              </div>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Control General Ledger posting windows for {schoolName || 'this school'}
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

        <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {successMessage && (
            <div
              style={{
                padding: '0.8rem 1rem',
                borderRadius: '8px',
                background: 'rgba(16, 185, 129, 0.15)',
                border: '1px solid #10B981',
                color: '#34D399',
                fontSize: '0.85rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
              }}
            >
              <CheckCircle2 size={16} />
              <span>{successMessage}</span>
            </div>
          )}

          {error && (
            <div
              style={{
                padding: '0.8rem 1rem',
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

          {/* Action bar */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
              Billing runs, invoices, payments, and GL journals require an <strong>OPEN</strong> accounting period.
            </span>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                type="button"
                onClick={fetchPeriods}
                className="btn-secondary"
                disabled={loading}
                style={{ padding: '0.5rem 0.75rem', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}
              >
                <RefreshCw size={14} />
                <span>Refresh</span>
              </button>
              {!showCreateForm && (
                <button
                  type="button"
                  id="btn-new-accounting-period"
                  onClick={() => {
                    setShowCreateForm(true);
                    setReviewingCreate(false);
                    setPendingAction(null);
                    setError(null);
                  }}
                  className="btn-primary"
                  style={{
                    padding: '0.5rem 0.9rem',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                  }}
                >
                  <Plus size={15} />
                  <span>New Accounting Period</span>
                </button>
              )}
            </div>
          </div>

          {/* Create Period Form + Explicit Review Confirmation */}
          {showCreateForm && (
            <div
              style={{
                padding: '1.15rem',
                borderRadius: '12px',
                background: 'rgba(15, 23, 42, 0.55)',
                border: '1px solid rgba(56, 189, 248, 0.35)',
              }}
            >
              {!reviewingCreate ? (
                <form onSubmit={handleReviewCreate} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <h3 style={{ fontSize: '0.95rem', fontWeight: 700, color: '#38BDF8' }}>
                      Create Accounting Period
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowCreateForm(false)}
                      className="btn-secondary"
                      style={{ padding: '0.25rem 0.6rem', fontSize: '0.75rem' }}
                    >
                      Cancel
                    </button>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.75rem' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
                        Academic Year *
                      </label>
                      <select
                        id="period-academic-year"
                        value={academicYearId}
                        onChange={(e) => setAcademicYearId(e.target.value)}
                        className="input-field"
                        required
                      >
                        <option value="">Select Academic Year</option>
                        {academicYears.map((y: any) => (
                          <option key={y.id} value={y.id}>
                            {y.name} {y.isCurrent ? '(Current)' : ''}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
                        Period Name *
                      </label>
                      <input
                        id="period-name"
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g. 2026/2027 First Term"
                        className="input-field"
                        required
                      />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.75rem' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
                        Start Date *
                      </label>
                      <input
                        id="period-start-date"
                        type="date"
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        className="input-field"
                        required
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
                        End Date *
                      </label>
                      <input
                        id="period-end-date"
                        type="date"
                        value={endDate}
                        onChange={(e) => setEndDate(e.target.value)}
                        className="input-field"
                        required
                      />
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: '0.25rem' }}>
                    <button type="submit" id="btn-review-period" className="btn-primary" style={{ padding: '0.55rem 1rem', fontSize: '0.84rem', fontWeight: 700 }}>
                      Review & Confirm Period
                    </button>
                  </div>
                </form>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#FBBF24' }}>
                    <ShieldCheck size={18} />
                    <h3 style={{ fontSize: '0.95rem', fontWeight: 700 }}>
                      Confirm New Accounting Period
                    </h3>
                  </div>

                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                      gap: '0.65rem',
                      padding: '0.85rem',
                      borderRadius: '8px',
                      background: 'rgba(15, 23, 42, 0.7)',
                      border: '1px solid var(--border-subtle)',
                      fontSize: '0.83rem',
                    }}
                  >
                    <div>
                      <span style={{ color: 'var(--text-secondary)', display: 'block', fontSize: '0.74rem' }}>School</span>
                      <strong style={{ color: 'var(--text-primary)' }}>{schoolName || schoolId}</strong>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-secondary)', display: 'block', fontSize: '0.74rem' }}>Academic Year</span>
                      <strong style={{ color: 'var(--text-primary)' }}>{selectedAcademicYear?.name || academicYearId}</strong>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-secondary)', display: 'block', fontSize: '0.74rem' }}>Period Name</span>
                      <strong style={{ color: 'var(--text-primary)' }}>{name.trim()}</strong>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-secondary)', display: 'block', fontSize: '0.74rem' }}>Date Range</span>
                      <strong style={{ color: 'var(--text-primary)' }}>{startDate} → {endDate}</strong>
                    </div>
                  </div>

                  <p style={{ fontSize: '0.8rem', color: '#34D399' }}>
                    Creating this period will immediately set its status to <strong>OPEN</strong>, enabling General Ledger postings, billing runs, and payments.
                  </p>

                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
                    <button
                      type="button"
                      onClick={() => setReviewingCreate(false)}
                      className="btn-secondary"
                      disabled={submitting}
                      style={{ padding: '0.5rem 0.9rem', fontSize: '0.82rem' }}
                    >
                      Back to Edit
                    </button>
                    <button
                      type="button"
                      id="btn-confirm-create-period"
                      onClick={handleConfirmCreate}
                      disabled={submitting}
                      className="btn-primary"
                      style={{
                        padding: '0.5rem 1.05rem',
                        fontSize: '0.82rem',
                        fontWeight: 700,
                        background: 'linear-gradient(135deg, #10B981 0%, #059669 100%)',
                        borderColor: '#10B981',
                      }}
                    >
                      {submitting ? 'Creating...' : 'Confirm & Open Period'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Close / Reopen Confirmation Banner */}
          {pendingAction && (
            <div
              style={{
                padding: '1rem',
                borderRadius: '10px',
                background:
                  pendingAction.type === 'CLOSE'
                    ? 'rgba(245, 158, 11, 0.12)'
                    : 'rgba(56, 189, 248, 0.12)',
                border: `1px solid ${pendingAction.type === 'CLOSE' ? '#F59E0B' : '#38BDF8'}`,
                display: 'flex',
                flexDirection: 'column',
                gap: '0.7rem',
              }}
            >
              <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                {pendingAction.type === 'CLOSE'
                  ? `Confirm Closing Period "${pendingAction.period.name}"?`
                  : `Confirm Reopening Period "${pendingAction.period.name}"?`}
              </div>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                {pendingAction.type === 'CLOSE'
                  ? 'Closing this period prevents new billing runs, invoices, payments, and GL postings until reopened by an authorized administrator.'
                  : 'Reopening this period restores OPEN status so authorized postings can resume. Existing posted journals, invoices, and historical audit records remain untouched.'}
              </p>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.55rem' }}>
                <button
                  type="button"
                  onClick={() => setPendingAction(null)}
                  disabled={submitting}
                  className="btn-secondary"
                  style={{ padding: '0.45rem 0.85rem', fontSize: '0.8rem' }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmStatusAction}
                  disabled={submitting}
                  className="btn-primary"
                  style={{ padding: '0.45rem 0.95rem', fontSize: '0.8rem', fontWeight: 700 }}
                >
                  {submitting
                    ? 'Processing...'
                    : pendingAction.type === 'CLOSE'
                      ? 'Confirm Close'
                      : 'Confirm Reopen'}
                </button>
              </div>
            </div>
          )}

          {/* Periods List */}
          <div
            style={{
              border: '1px solid var(--border-subtle)',
              borderRadius: '12px',
              overflow: 'hidden',
            }}
          >
            {loading ? (
              <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                Loading accounting periods...
              </div>
            ) : periods.length === 0 ? (
              <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                No accounting periods configured yet for this school. Click <strong>New Accounting Period</strong> above to create and open one.
              </div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
                <thead>
                  <tr style={{ background: 'rgba(15, 23, 42, 0.5)', borderBottom: '1px solid var(--border-subtle)', textAlign: 'left' }}>
                    <th style={{ padding: '0.75rem 1rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Period Name</th>
                    <th style={{ padding: '0.75rem 1rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Academic Year</th>
                    <th style={{ padding: '0.75rem 1rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Date Range</th>
                    <th style={{ padding: '0.75rem 1rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Status</th>
                    <th style={{ padding: '0.75rem 1rem', color: 'var(--text-secondary)', fontWeight: 600, textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {periods.map((p) => (
                    <tr key={p.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                      <td style={{ padding: '0.8rem 1rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                        {p.name}
                      </td>
                      <td style={{ padding: '0.8rem 1rem', color: 'var(--text-secondary)' }}>
                        {p.academicYear?.name || '—'}
                      </td>
                      <td style={{ padding: '0.8rem 1rem', color: 'var(--text-secondary)' }}>
                        {formatDate(p.startDate)} – {formatDate(p.endDate)}
                      </td>
                      <td style={{ padding: '0.8rem 1rem' }}>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.3rem',
                            padding: '0.2rem 0.55rem',
                            borderRadius: '999px',
                            fontSize: '0.74rem',
                            fontWeight: 700,
                            background:
                              p.status === 'OPEN'
                                ? 'rgba(16, 185, 129, 0.16)'
                                : 'rgba(148, 163, 184, 0.16)',
                            color: p.status === 'OPEN' ? '#34D399' : '#CBD5E1',
                            border: `1px solid ${
                              p.status === 'OPEN'
                                ? 'rgba(16, 185, 129, 0.4)'
                                : 'rgba(148, 163, 184, 0.3)'
                            }`,
                          }}
                        >
                          {p.status === 'OPEN' ? <Unlock size={12} /> : <Lock size={12} />}
                          {p.status}
                        </span>
                      </td>
                      <td style={{ padding: '0.8rem 1rem', textAlign: 'right' }}>
                        {p.status === 'OPEN' ? (
                          <button
                            type="button"
                            onClick={() => setPendingAction({ type: 'CLOSE', period: p })}
                            className="btn-secondary"
                            style={{ padding: '0.35rem 0.7rem', fontSize: '0.76rem', color: '#F59E0B', borderColor: 'rgba(245, 158, 11, 0.35)' }}
                          >
                            Close Period
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setPendingAction({ type: 'REOPEN', period: p })}
                            className="btn-secondary"
                            style={{ padding: '0.35rem 0.7rem', fontSize: '0.76rem', color: '#38BDF8', borderColor: 'rgba(56, 189, 248, 0.35)' }}
                          >
                            Reopen Period
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
