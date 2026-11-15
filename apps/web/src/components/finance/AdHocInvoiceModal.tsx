'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  FinFeeCategory,
  ChartOfAccount,
  formatCurrency,
} from './finance-types';
import {
  X,
  Plus,
  Trash2,
  AlertCircle,
  CheckCircle2,
  FilePlus2,
  Search,
} from 'lucide-react';

interface AdHocItemState {
  name: string;
  category: FinFeeCategory;
  quantity: number;
  unitAmount: number;
  revenueAccountId: string;
  description?: string;
}

interface AdHocInvoiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  schoolId: string;
  academicYears: any[];
  campuses: any[];
  accounts: ChartOfAccount[];
  students: any[];
  onSearchStudents?: (term: string) => Promise<any[]>;
  onSave: (payload: {
    schoolId: string;
    studentId: string;
    academicYearId: string;
    termId: string;
    campusId?: string;
    dueDate: string;
    items: Array<{
      name: string;
      category: FinFeeCategory;
      quantity: number;
      unitAmount: number;
      revenueAccountId: string;
      description?: string;
    }>;
    idempotencyKey?: string;
    replacedInvoiceId?: string;
    justification?: string;
    notes?: string;
  }) => Promise<void>;
}

const CATEGORIES: Array<{ value: FinFeeCategory; label: string }> = [
  { value: 'TUITION', label: 'Academic Tuition' },
  { value: 'FACILITY_LEVY', label: 'Facility Levy' },
  { value: 'DEVELOPMENT_LEVY', label: 'Development Levy' },
  { value: 'EXAMINATION', label: 'Examination Fee' },
  { value: 'ELECTIVE_ACTIVITY', label: 'Elective Activity / Transport' },
  { value: 'MATERIAL', label: 'Books & Uniform Materials' },
  { value: 'BOARDING', label: 'Boarding & Hostel' },
  { value: 'OTHER', label: 'Other Sundry' },
];

export function AdHocInvoiceModal({
  isOpen,
  onClose,
  schoolId,
  academicYears,
  campuses,
  accounts,
  students: initialStudents,
  onSearchStudents,
  onSave,
}: AdHocInvoiceModalProps) {
  const [studentId, setStudentId] = useState('');
  const [studentSearch, setStudentSearch] = useState('');
  const [studentList, setStudentList] = useState<any[]>(initialStudents || []);
  const [isSearchingStudents, setIsSearchingStudents] = useState(false);

  const [academicYearId, setAcademicYearId] = useState('');
  const [termId, setTermId] = useState('');
  const [campusId, setCampusId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [notes, setNotes] = useState('');

  // Replacement Link state
  const [isReplacement, setIsReplacement] = useState(false);
  const [replacedInvoiceId, setReplacedInvoiceId] = useState('');
  const [justification, setJustification] = useState('');

  // Items State
  const revenueAccounts = useMemo(() => {
    return accounts.filter((a) => a.category === 'REVENUE' || a.code.startsWith('4') || a.code === '2030');
  }, [accounts]);

  const defaultAccountId = revenueAccounts[0]?.id || accounts[0]?.id || '';

  const [items, setItems] = useState<AdHocItemState[]>([
    {
      name: '',
      category: 'OTHER',
      quantity: 1,
      unitAmount: 0,
      revenueAccountId: defaultAccountId,
      description: '',
    },
  ]);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Initialize modal
  useEffect(() => {
    if (isOpen) {
      const today = new Date();
      const due = new Date();
      due.setDate(today.getDate() + 14);
      setDueDate(due.toISOString().split('T')[0]);

      setIdempotencyKey(
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `adhoc-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`
      );

      setError(null);
      setIsReplacement(false);
      setReplacedInvoiceId('');
      setJustification('');
      setNotes('');
      setStudentSearch('');
      setStudentList(initialStudents || []);
      setStudentId('');

      if (academicYears.length > 0 && !academicYearId) {
        const curYear = academicYears.find((y) => y.isCurrent) || academicYears[0];
        setAcademicYearId(curYear.id);
        const terms = curYear.terms || [];
        const curTerm = terms.find((t: any) => t.isCurrent) || terms[0];
        if (curTerm) setTermId(curTerm.id);
      }

      setItems([
        {
          name: '',
          category: 'OTHER',
          quantity: 1,
          unitAmount: 0,
          revenueAccountId: defaultAccountId,
          description: '',
        },
      ]);
    }
  }, [isOpen, academicYears, defaultAccountId, initialStudents]);

  // Sync available terms
  const availableTerms = useMemo(() => {
    const yr = academicYears.find((y) => y.id === academicYearId);
    return yr?.terms || [];
  }, [academicYears, academicYearId]);

  // Handle student search
  const handleStudentSearchChange = async (query: string) => {
    setStudentSearch(query);
    if (!query || query.length < 2) {
      setStudentList(initialStudents || []);
      return;
    }
    if (onSearchStudents) {
      setIsSearchingStudents(true);
      try {
        const results = await onSearchStudents(query);
        setStudentList(results || []);
      } catch {
        // Fallback to local filter
        setStudentList(
          (initialStudents || []).filter(
            (s) =>
              s.firstName?.toLowerCase().includes(query.toLowerCase()) ||
              s.lastName?.toLowerCase().includes(query.toLowerCase()) ||
              s.studentNumber?.toLowerCase().includes(query.toLowerCase())
          )
        );
      } finally {
        setIsSearchingStudents(false);
      }
    }
  };

  // Add Item
  const handleAddItem = () => {
    setItems([
      ...items,
      {
        name: '',
        category: 'OTHER',
        quantity: 1,
        unitAmount: 0,
        revenueAccountId: defaultAccountId,
        description: '',
      },
    ]);
  };

  // Remove Item
  const handleRemoveItem = (index: number) => {
    if (items.length <= 1) return;
    setItems(items.filter((_, idx) => idx !== index));
  };

  // Update Item Field
  const handleItemChange = (index: number, field: keyof AdHocItemState, value: any) => {
    const next = [...items];
    next[index] = { ...next[index], [field]: value };
    setItems(next);
  };

  // Grand Total Calculation
  const grandTotal = useMemo(() => {
    return items.reduce((sum, item) => sum + (Number(item.quantity) || 1) * (Number(item.unitAmount) || 0), 0);
  }, [items]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!studentId) {
      setError('Please select a student.');
      return;
    }
    if (!academicYearId || !termId) {
      setError('Academic session and term are required.');
      return;
    }
    if (!dueDate) {
      setError('Due date is required.');
      return;
    }

    // Validate Items
    for (let i = 0; i < items.length; i++) {
      const itm = items[i];
      if (!itm.name.trim()) {
        setError(`Item #${i + 1} must have a name.`);
        return;
      }
      if (Number(itm.unitAmount) <= 0) {
        setError(`Item #${i + 1} amount must be greater than zero.`);
        return;
      }
      if (!itm.revenueAccountId) {
        setError(`Item #${i + 1} must have an assigned Revenue Account.`);
        return;
      }
    }

    // Replacement validation
    if (isReplacement) {
      if (!replacedInvoiceId) {
        setError('Please provide the Replaced Invoice ID.');
        return;
      }
      if (justification.trim().length < 15) {
        setError('Replacement audit justification must be at least 15 characters long.');
        return;
      }
    }

    setSubmitting(true);
    setError(null);

    try {
      await onSave({
        schoolId,
        studentId,
        academicYearId,
        termId,
        campusId: campusId || undefined,
        dueDate,
        items: items.map((i) => ({
          name: i.name.trim(),
          category: i.category,
          quantity: Number(i.quantity) || 1,
          unitAmount: Number(i.unitAmount),
          revenueAccountId: i.revenueAccountId,
          description: i.description?.trim() || undefined,
        })),
        idempotencyKey: idempotencyKey || undefined,
        replacedInvoiceId: isReplacement ? replacedInvoiceId.trim() : undefined,
        justification: isReplacement ? justification.trim() : undefined,
        notes: notes?.trim() || undefined,
      });
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to create ad-hoc invoice.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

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
          maxWidth: '780px',
          maxHeight: '92vh',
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
                background: 'rgba(13, 148, 136, 0.2)',
                border: '1px solid rgba(13, 148, 136, 0.4)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#14B8A6',
              }}
            >
              <FilePlus2 size={20} />
            </div>
            <div>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                Create Ad-Hoc Student Invoice
              </h2>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Issue a customized single-student billing obligation outside the standard cohort run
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

          {/* Student Picker */}
          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
              Student Beneficiary *
            </label>
            <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.5rem' }}>
              <input
                id="adhoc-student-search"
                type="text"
                placeholder="Search student by name or ID number..."
                value={studentSearch}
                onChange={(e) => handleStudentSearchChange(e.target.value)}
                className="input-field"
                style={{ flex: 1, padding: '0.5rem 0.75rem', fontSize: '0.85rem' }}
              />
            </div>
            <select
              id="adhoc-student-select"
              value={studentId}
              onChange={(e) => setStudentId(e.target.value)}
              className="input-field"
              style={{ width: '100%', padding: '0.55rem' }}
              required
            >
              <option value="">Select Enrolled Student</option>
              {studentList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.firstName} {s.lastName} ({s.studentNumber || s.id})
                </option>
              ))}
            </select>
          </div>

          {/* Context: Session, Term, Campus, Due Date */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.75rem' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
                Session *
              </label>
              <select
                id="adhoc-academic-year"
                value={academicYearId}
                onChange={(e) => {
                  setAcademicYearId(e.target.value);
                  const yr = academicYears.find((y) => y.id === e.target.value);
                  const terms = yr?.terms || [];
                  const cur = terms.find((t: any) => t.isCurrent) || terms[0];
                  if (cur) setTermId(cur.id);
                }}
                className="input-field"
                style={{ width: '100%', padding: '0.55rem' }}
                required
              >
                <option value="">Select Session</option>
                {academicYears.map((y) => (
                  <option key={y.id} value={y.id}>
                    {y.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
                Term *
              </label>
              <select
                id="adhoc-term"
                value={termId}
                onChange={(e) => setTermId(e.target.value)}
                className="input-field"
                style={{ width: '100%', padding: '0.55rem' }}
                required
              >
                <option value="">Select Term</option>
                {availableTerms.map((t: any) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
                Campus
              </label>
              <select
                id="adhoc-campus"
                value={campusId}
                onChange={(e) => setCampusId(e.target.value)}
                className="input-field"
                style={{ width: '100%', padding: '0.55rem' }}
              >
                <option value="">🌐 School-Wide</option>
                {campuses.map((c) => (
                  <option key={c.id} value={c.id}>
                    📍 {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
                Payment Due Date *
              </label>
              <input
                id="adhoc-due-date"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="input-field"
                style={{ width: '100%', padding: '0.55rem' }}
                required
              />
            </div>
          </div>

          {/* Replacement Link Checkbox & Inputs */}
          <div
            style={{
              padding: '0.85rem 1rem',
              borderRadius: '10px',
              background: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.6rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <input
                id="adhoc-is-replacement"
                type="checkbox"
                checked={isReplacement}
                onChange={(e) => setIsReplacement(e.target.checked)}
                style={{ cursor: 'pointer' }}
              />
              <label htmlFor="adhoc-is-replacement" style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-primary)', cursor: 'pointer' }}>
                This ad-hoc invoice replaces a previously voided invoice
              </label>
            </div>

            {isReplacement && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '0.25rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '0.2rem' }}>
                    Replaced Invoice UUID *
                  </label>
                  <input
                    id="adhoc-replaced-invoice-id"
                    type="text"
                    placeholder="Enter UUID of voided invoice..."
                    value={replacedInvoiceId}
                    onChange={(e) => setReplacedInvoiceId(e.target.value)}
                    className="input-field"
                    style={{ width: '100%', padding: '0.45rem', fontSize: '0.8rem', fontFamily: 'monospace' }}
                    required={isReplacement}
                  />
                </div>
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '0.2rem' }}>
                    <span>Audit Justification Reason (min 15 chars) *</span>
                    <span style={{ color: justification.length >= 15 ? '#34D399' : '#F87171' }}>
                      {justification.length} / 15 min
                    </span>
                  </div>
                  <input
                    id="adhoc-replacement-justification"
                    type="text"
                    placeholder="Provide formal accounting justification for replacing the voided invoice..."
                    value={justification}
                    onChange={(e) => setJustification(e.target.value)}
                    className="input-field"
                    style={{ width: '100%', padding: '0.45rem', fontSize: '0.8rem' }}
                    required={isReplacement}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Dynamic Fee Items Builder */}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.65rem' }}>
              <h3 style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--gold-glow)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Custom Fee Line Items ({items.length})
              </h3>
              <button
                id="btn-add-adhoc-item"
                type="button"
                onClick={handleAddItem}
                className="btn-secondary"
                style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', padding: '0.4rem 0.75rem', fontSize: '0.8rem' }}
              >
                <Plus size={14} />
                <span>Add Item</span>
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              {items.map((item, idx) => (
                <div
                  key={idx}
                  style={{
                    padding: '0.85rem',
                    borderRadius: '10px',
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border-subtle)',
                    display: 'grid',
                    gridTemplateColumns: '2fr 1.2fr 0.8fr 1.2fr 1.5fr auto',
                    gap: '0.5rem',
                    alignItems: 'center',
                  }}
                >
                  {/* Item Name */}
                  <input
                    type="text"
                    placeholder="Fee Item Name (e.g., Lab Breakage)"
                    value={item.name}
                    onChange={(e) => handleItemChange(idx, 'name', e.target.value)}
                    className="input-field"
                    style={{ padding: '0.45rem 0.6rem', fontSize: '0.8rem' }}
                    required
                  />

                  {/* Category */}
                  <select
                    value={item.category}
                    onChange={(e) => handleItemChange(idx, 'category', e.target.value)}
                    className="input-field"
                    style={{ padding: '0.45rem 0.5rem', fontSize: '0.785rem' }}
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>

                  {/* Quantity */}
                  <input
                    type="number"
                    min="1"
                    placeholder="Qty"
                    value={item.quantity}
                    onChange={(e) => handleItemChange(idx, 'quantity', Math.max(1, parseInt(e.target.value, 10) || 1))}
                    className="input-field"
                    style={{ padding: '0.45rem 0.5rem', fontSize: '0.8rem', textAlign: 'center' }}
                    required
                  />

                  {/* Unit Amount */}
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="Amount (₦)"
                    value={item.unitAmount}
                    onChange={(e) => handleItemChange(idx, 'unitAmount', parseFloat(e.target.value) || 0)}
                    className="input-field"
                    style={{ padding: '0.45rem 0.6rem', fontSize: '0.8rem', textAlign: 'right' }}
                    required
                  />

                  {/* Revenue Account Picker */}
                  <select
                    value={item.revenueAccountId}
                    onChange={(e) => handleItemChange(idx, 'revenueAccountId', e.target.value)}
                    className="input-field"
                    style={{ padding: '0.45rem 0.5rem', fontSize: '0.75rem' }}
                    required
                  >
                    {revenueAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.code} - {acc.name}
                      </option>
                    ))}
                  </select>

                  {/* Remove Button */}
                  <button
                    type="button"
                    onClick={() => handleRemoveItem(idx)}
                    disabled={items.length <= 1}
                    className="btn-secondary"
                    style={{
                      padding: '0.45rem',
                      borderRadius: '6px',
                      opacity: items.length <= 1 ? 0.3 : 1,
                      color: '#F87171',
                    }}
                    title="Remove item"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>

            {/* Total Footer Banner */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                alignItems: 'center',
                gap: '1rem',
                marginTop: '0.75rem',
                padding: '0.75rem 1rem',
                background: 'rgba(10, 25, 46, 0.6)',
                borderRadius: '8px',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <span style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>Calculated Net Total:</span>
              <span style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--gold-glow)' }}>
                {formatCurrency(grandTotal)}
              </span>
            </div>
          </div>

          {/* Idempotency Key & Memo */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: '0.75rem' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '0.2rem' }}>
                Client Idempotency Key
              </label>
              <input
                id="adhoc-idempotency-key"
                type="text"
                value={idempotencyKey}
                onChange={(e) => setIdempotencyKey(e.target.value)}
                className="input-field"
                style={{ width: '100%', padding: '0.45rem', fontSize: '0.75rem', fontFamily: 'monospace' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '0.2rem' }}>
                Audit Memo / Notes
              </label>
              <input
                id="adhoc-notes"
                type="text"
                placeholder="Optional administrative memo..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="input-field"
                style={{ width: '100%', padding: '0.45rem', fontSize: '0.8rem' }}
              />
            </div>
          </div>

          {/* Footer Submit */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              gap: '0.75rem',
              borderTop: '1px solid var(--border-subtle)',
              paddingTop: '1.25rem',
              marginTop: '0.5rem',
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
              id="btn-submit-adhoc-invoice"
              type="submit"
              disabled={submitting || !studentId || grandTotal <= 0}
              className="btn-primary"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.65rem 1.5rem',
                background: 'linear-gradient(135deg, #0D9488 0%, #0F766E 100%)',
                opacity: submitting || !studentId || grandTotal <= 0 ? 0.5 : 1,
                cursor: submitting || !studentId || grandTotal <= 0 ? 'not-allowed' : 'pointer',
              }}
            >
              <FilePlus2 size={16} />
              <span>{submitting ? 'Generating Invoice...' : 'Generate Ad-Hoc Invoice'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

