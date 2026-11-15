'use client';

import React from 'react';
import {
  InvoiceRecord,
  FinInvoiceStatus,
  formatCurrency,
  formatDate,
} from './finance-types';
import { InvoiceStatusBadge } from './InvoiceStatusBadge';
import {
  Search,
  Filter,
  Eye,
  Printer,
  Ban,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  FileSpreadsheet,
  CreditCard,
} from 'lucide-react';

interface InvoicesTableProps {
  invoices: InvoiceRecord[];
  totalCount: number;
  loading: boolean;
  search: string;
  onSearchChange: (value: string) => void;
  selectedStatus: string;
  onStatusChange: (status: string) => void;
  selectedCampusId: string;
  onCampusChange: (campusId: string) => void;
  selectedClassId: string;
  onClassChange: (classId: string) => void;
  campuses: Array<{ id: string; name: string }>;
  classes: Array<{ id: string; name: string }>;
  page: number;
  limit: number;
  onPageChange: (newPage: number) => void;
  onLimitChange: (newLimit: number) => void;
  onResetFilters: () => void;
  onSelectInvoice: (invoice: InvoiceRecord) => void;
  onPrintInvoice: (invoice: InvoiceRecord) => void;
  onVoidInvoice: (invoice: InvoiceRecord) => void;
  onRecordPayment?: (invoice: InvoiceRecord) => void;
}

export function InvoicesTable({
  invoices,
  totalCount,
  loading,
  search,
  onSearchChange,
  selectedStatus,
  onStatusChange,
  selectedCampusId,
  onCampusChange,
  selectedClassId,
  onClassChange,
  campuses,
  classes,
  page,
  limit,
  onPageChange,
  onLimitChange,
  onResetFilters,
  onSelectInvoice,
  onPrintInvoice,
  onVoidInvoice,
  onRecordPayment,
}: InvoicesTableProps) {
  const totalPages = Math.ceil(totalCount / limit) || 1;
  const startItem = totalCount === 0 ? 0 : (page - 1) * limit + 1;
  const endItem = Math.min(page * limit, totalCount);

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
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center', flex: 1 }}>
          {/* Search Input */}
          <div style={{ position: 'relative', minWidth: '240px', flex: '1 1 240px' }}>
            <Search
              size={16}
              style={{
                position: 'absolute',
                left: '0.75rem',
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
              }}
            />
            <input
              id="invoice-search-input"
              type="text"
              placeholder="Search by invoice # or student..."
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              className="input-field"
              style={{
                width: '100%',
                paddingLeft: '2.25rem',
                paddingRight: '0.75rem',
                paddingTop: '0.55rem',
                paddingBottom: '0.55rem',
                fontSize: '0.875rem',
              }}
            />
          </div>

          {/* Status Filter */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Filter size={14} color="var(--text-muted)" />
            <select
              id="invoice-status-filter"
              value={selectedStatus}
              onChange={(e) => onStatusChange(e.target.value)}
              className="input-field"
              style={{ padding: '0.55rem 0.75rem', fontSize: '0.85rem' }}
            >
              <option value="ALL">All Statuses</option>
              <option value="ISSUED">Issued</option>
              <option value="PARTIALLY_PAID">Partially Paid</option>
              <option value="PAID">Paid</option>
              <option value="OVERDUE">Overdue</option>
              <option value="VOIDED">Voided</option>
              <option value="DRAFT">Draft</option>
            </select>
          </div>

          {/* Campus Filter */}
          <select
            id="invoice-campus-filter"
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

          {/* Class Filter */}
          <select
            id="invoice-class-filter"
            value={selectedClassId}
            onChange={(e) => onClassChange(e.target.value)}
            className="input-field"
            style={{ padding: '0.55rem 0.75rem', fontSize: '0.85rem' }}
          >
            <option value="ALL">All Classes</option>
            {classes.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {cls.name}
              </option>
            ))}
          </select>
        </div>

        {/* Reset Filters */}
        <button
          id="btn-reset-invoice-filters"
          onClick={onResetFilters}
          className="btn-secondary"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
            padding: '0.55rem 0.85rem',
            fontSize: '0.825rem',
          }}
          title="Reset all filters"
        >
          <RotateCcw size={14} />
          <span>Reset</span>
        </button>
      </div>

      {/* Invoices Table Container */}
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
            id="invoices-data-table"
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
                <th style={{ padding: '0.85rem 1rem' }}>Invoice #</th>
                <th style={{ padding: '0.85rem 1rem' }}>Student</th>
                <th style={{ padding: '0.85rem 1rem' }}>Term / Context</th>
                <th style={{ padding: '0.85rem 1rem' }}>Total</th>
                <th style={{ padding: '0.85rem 1rem' }}>Paid</th>
                <th style={{ padding: '0.85rem 1rem' }}>Balance</th>
                <th style={{ padding: '0.85rem 1rem' }}>Due Date</th>
                <th style={{ padding: '0.85rem 1rem' }}>Status</th>
                <th style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={9} style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
                    Loading invoices ledger...
                  </td>
                </tr>
              ) : invoices.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ padding: '3.5rem 1rem', textAlign: 'center' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem' }}>
                      <FileSpreadsheet size={36} color="var(--text-muted)" />
                      <p style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>No invoices found</p>
                      <p style={{ color: 'var(--text-muted)', fontSize: '0.825rem', maxWidth: '360px' }}>
                        No billing invoices match the active filters. Execute a billing run or issue an ad-hoc invoice to populate records.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                invoices.map((inv) => {
                  const studentName = `${inv.student.firstName} ${inv.student.lastName}`;
                  const isVoided = inv.status === 'VOIDED';
                  const isPaidInFull = inv.status === 'PAID' || Number(inv.balanceRemaining) <= 0;
                  const canVoid = !isVoided && !isPaidInFull;

                  return (
                    <tr
                      key={inv.id}
                      data-testid={`invoice-row-${inv.id}`}
                      style={{
                        borderBottom: '1px solid var(--border-subtle)',
                        transition: 'background 0.15s ease',
                      }}
                      className="table-row-hover"
                    >
                      {/* Invoice Number */}
                      <td style={{ padding: '0.85rem 1rem' }}>
                        <button
                          onClick={() => onSelectInvoice(inv)}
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
                          {inv.invoiceNumber}
                        </button>
                        {inv.feeStructure ? (
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            {inv.feeStructure.name}
                          </div>
                        ) : (
                          <div style={{ fontSize: '0.75rem', color: '#38BDF8' }}>
                            Ad-Hoc Custom
                          </div>
                        )}
                      </td>

                      {/* Student */}
                      <td style={{ padding: '0.85rem 1rem' }}>
                        <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{studentName}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                          {inv.student.studentNumber}
                        </div>
                      </td>

                      {/* Term / Campus */}
                      <td style={{ padding: '0.85rem 1rem', fontSize: '0.825rem' }}>
                        <div style={{ color: 'var(--text-primary)' }}>
                          {inv.term?.name || '—'}
                        </div>
                        <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>
                          {inv.campus?.name ? `📍 ${inv.campus.name}` : '🌐 School-Wide'}
                        </div>
                      </td>

                      {/* Total */}
                      <td style={{ padding: '0.85rem 1rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                        {formatCurrency(inv.totalAmount)}
                      </td>

                      {/* Paid */}
                      <td style={{ padding: '0.85rem 1rem', color: '#34D399' }}>
                        {formatCurrency(inv.paidAmount)}
                      </td>

                      {/* Balance */}
                      <td
                        style={{
                          padding: '0.85rem 1rem',
                          fontWeight: 700,
                          color: Number(inv.balanceRemaining) > 0 ? '#F87171' : 'var(--text-muted)',
                        }}
                      >
                        {formatCurrency(inv.balanceRemaining)}
                      </td>

                      {/* Due Date */}
                      <td style={{ padding: '0.85rem 1rem', fontSize: '0.825rem', color: 'var(--text-secondary)' }}>
                        {formatDate(inv.dueDate)}
                      </td>

                      {/* Status */}
                      <td style={{ padding: '0.85rem 1rem' }}>
                        <InvoiceStatusBadge status={inv.status} />
                      </td>

                      {/* Actions */}
                      <td style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: '0.4rem', alignItems: 'center' }}>
                          {!isVoided && !isPaidInFull && onRecordPayment && (
                            <button
                              data-testid={`btn-pay-${inv.id}`}
                              onClick={() => onRecordPayment(inv)}
                              className="btn-primary"
                              style={{
                                padding: '0.4rem 0.6rem',
                                fontSize: '0.75rem',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.25rem',
                                background: '#059669',
                                borderColor: '#10B981',
                                color: '#FFFFFF',
                                fontWeight: 600,
                              }}
                              title="Record payment at Cashier desk"
                            >
                              <CreditCard size={13} />
                              <span>Pay</span>
                            </button>
                          )}
                          <button
                            data-testid={`btn-view-${inv.id}`}
                            onClick={() => onSelectInvoice(inv)}
                            className="btn-secondary"
                            style={{ padding: '0.4rem 0.6rem', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}
                            title="View invoice details"
                          >
                            <Eye size={13} />
                            <span>View</span>
                          </button>
                          <button
                            data-testid={`btn-print-${inv.id}`}
                            onClick={() => onPrintInvoice(inv)}
                            className="btn-secondary"
                            style={{ padding: '0.4rem 0.6rem', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}
                            title="Print branded invoice"
                          >
                            <Printer size={13} />
                            <span>Print</span>
                          </button>
                          {canVoid && (
                            <button
                              data-testid={`btn-void-${inv.id}`}
                              onClick={() => onVoidInvoice(inv)}
                              className="btn-secondary"
                              style={{
                                padding: '0.4rem 0.6rem',
                                fontSize: '0.75rem',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.25rem',
                                color: '#F87171',
                                borderColor: 'rgba(239, 68, 68, 0.3)',
                              }}
                              title="Void invoice with audit reason"
                            >
                              <Ban size={13} />
                              <span>Void</span>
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
            <strong style={{ color: 'var(--text-primary)' }}>{totalCount}</strong> invoices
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
                id="btn-prev-page"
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
                id="btn-next-page"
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

