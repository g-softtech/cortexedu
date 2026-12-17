'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { FinBillingTargetType, formatCurrency } from './finance-types';
import { X, Layers, Calendar, Building2, AlertCircle, CheckCircle2, ShieldCheck, Sparkles } from 'lucide-react';

interface BillingWizardModalProps {
  isOpen: boolean;
  onClose: () => void;
  schoolId: string;
  academicYears: any[];
  campuses: any[];
  classes: any[];
  feeStructures: any[];
  onOpenAccountingPeriods?: () => void;
  onExecute: (payload: {
    schoolId: string;
    academicYearId: string;
    termId: string;
    feeStructureId: string;
    targetType: FinBillingTargetType;
    targetScopeId: string;
    campusId?: string;
    effectiveDate?: string;
    dueDate: string;
    idempotencyKey?: string;
    allowReplacementOfVoided?: boolean;
    notes?: string;
  }) => Promise<void>;
}

export function BillingWizardModal({
  isOpen,
  onClose,
  schoolId,
  academicYears,
  campuses,
  classes,
  feeStructures,
  onOpenAccountingPeriods,
  onExecute,
}: BillingWizardModalProps) {
  const [academicYearId, setAcademicYearId] = useState('');
  const [termId, setTermId] = useState('');
  const [campusId, setCampusId] = useState('');
  const [targetType, setTargetType] = useState<FinBillingTargetType>('SCHOOL_WIDE');
  const [targetScopeId, setTargetScopeId] = useState('SCHOOL_WIDE');
  const [feeStructureId, setFeeStructureId] = useState('');
  const [effectiveDate, setEffectiveDate] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [allowReplacementOfVoided, setAllowReplacementOfVoided] = useState(false);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Initialize dates and idempotency key on open
  useEffect(() => {
    if (isOpen) {
      const today = new Date();
      const todayStr = today.toISOString().split('T')[0];
      const due = new Date();
      due.setDate(today.getDate() + 30);
      const dueStr = due.toISOString().split('T')[0];

      setEffectiveDate(todayStr);
      setDueDate(dueStr);
      setIdempotencyKey(
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `br-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`
      );
      setError(null);
      setAllowReplacementOfVoided(false);
      setNotes('');

      // Auto-populate academic year & term
      if (academicYears.length > 0 && !academicYearId) {
        const curYear = academicYears.find((y) => y.isCurrent) || academicYears[0];
        setAcademicYearId(curYear.id);
        const terms = curYear.terms || [];
        const curTerm = terms.find((t: any) => t.isCurrent) || terms[0];
        if (curTerm) setTermId(curTerm.id);
      }
    }
  }, [isOpen, academicYears]);

  // Derived terms for active year
  const availableTerms = useMemo(() => {
    const yr = academicYears.find((y) => y.id === academicYearId);
    return yr?.terms || [];
  }, [academicYears, academicYearId]);

  // Sync term when year changes
  const handleYearChange = (newYearId: string) => {
    setAcademicYearId(newYearId);
    const yr = academicYears.find((y) => y.id === newYearId);
    const terms = yr?.terms || [];
    const curTerm = terms.find((t: any) => t.isCurrent) || terms[0];
    setTermId(curTerm ? curTerm.id : '');
    setFeeStructureId('');
  };

  // Filter published fee structures for the chosen year and term
  const filteredFeeStructures = useMemo(() => {
    return feeStructures.filter((fs) => {
      const yearMatches = !academicYearId || fs.academicYearId === academicYearId || fs.academicYear?.id === academicYearId;
      const termMatches = !termId || fs.termId === termId || fs.term?.id === termId;
      const isPublished = fs.status === 'PUBLISHED';
      return yearMatches && termMatches && isPublished;
    });
  }, [feeStructures, academicYearId, termId]);

  // Selected fee structure details
  const selectedFeeStructure = useMemo(() => {
    return feeStructures.find((fs) => fs.id === feeStructureId);
  }, [feeStructures, feeStructureId]);

  // Target Scope handling
  const handleTargetTypeChange = (type: FinBillingTargetType) => {
    setTargetType(type);
    if (type === 'SCHOOL_WIDE') {
      setTargetScopeId('SCHOOL_WIDE');
    } else if (type === 'CAMPUS') {
      setTargetScopeId(campusId || campuses[0]?.id || '');
    } else if (type === 'CLASS') {
      setTargetScopeId(classes[0]?.id || '');
    } else if (type === 'CLASS_ARM') {
      // Pick first class's first arm if available
      const cls = classes[0];
      setTargetScopeId(cls?.arms?.[0]?.id || cls?.id || '');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!academicYearId || !termId) {
      setError('Academic Year and Term are required.');
      return;
    }
    if (!feeStructureId) {
      setError('Please select a published Fee Structure to apply.');
      return;
    }
    if (!dueDate) {
      setError('Invoice due date is required.');
      return;
    }
    if (!targetScopeId) {
      setError('Please select a target cohort scope.');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      await onExecute({
        schoolId,
        academicYearId,
        termId,
        feeStructureId,
        targetType,
        targetScopeId,
        campusId: campusId || undefined,
        effectiveDate: effectiveDate || undefined,
        dueDate,
        idempotencyKey: idempotencyKey || undefined,
        allowReplacementOfVoided,
        notes: notes || undefined,
      });
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to initiate billing run.');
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
          maxWidth: '680px',
          maxHeight: '90vh',
          overflowY: 'auto',
          boxShadow: 'var(--shadow-card)',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Modal Header */}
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
                background: 'linear-gradient(135deg, rgba(217, 119, 6, 0.2) 0%, rgba(13, 148, 136, 0.2) 100%)',
                border: '1px solid rgba(217, 119, 6, 0.4)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--gold-glow)',
              }}
            >
              <Sparkles size={20} />
            </div>
            <div>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                Initiate Cohort Billing Run
              </h2>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Generate official student invoices and balanced general ledger entries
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
                flexDirection: 'column',
                gap: '0.6rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <AlertCircle size={16} />
                <span>{error}</span>
              </div>
              {error.toLowerCase().includes('accounting period') && onOpenAccountingPeriods && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', paddingTop: '0.35rem', borderTop: '1px solid rgba(239, 68, 68, 0.25)' }}>
                  <span style={{ fontSize: '0.78rem', color: '#FCA5A5' }}>
                    Create and open an accounting period before executing a billing run.
                  </span>
                  <button
                    type="button"
                    id="btn-wizard-open-periods"
                    onClick={() => {
                      onClose();
                      onOpenAccountingPeriods();
                    }}
                    className="btn-secondary"
                    style={{
                      padding: '0.35rem 0.75rem',
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      color: '#34D399',
                      borderColor: 'rgba(16, 185, 129, 0.5)',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    Open Accounting Periods
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Section 1: Academic Scope */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <h3 style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--gold-glow)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              1. Academic Context & Campus
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
                  Academic Session *
                </label>
                <select
                  id="wizard-academic-year"
                  value={academicYearId}
                  onChange={(e) => handleYearChange(e.target.value)}
                  className="input-field"
                  style={{ width: '100%', padding: '0.55rem' }}
                  required
                >
                  <option value="">Select Session</option>
                  {academicYears.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.name} {y.isCurrent ? '(Current)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
                  Term *
                </label>
                <select
                  id="wizard-term"
                  value={termId}
                  onChange={(e) => {
                    setTermId(e.target.value);
                    setFeeStructureId('');
                  }}
                  className="input-field"
                  style={{ width: '100%', padding: '0.55rem' }}
                  required
                >
                  <option value="">Select Term</option>
                  {availableTerms.map((t: any) => (
                    <option key={t.id} value={t.id}>
                      {t.name} {t.isCurrent ? '(Current)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
                  Campus Restriction
                </label>
                <select
                  id="wizard-campus"
                  value={campusId}
                  onChange={(e) => {
                    setCampusId(e.target.value);
                    if (targetType === 'CAMPUS') setTargetScopeId(e.target.value);
                  }}
                  className="input-field"
                  style={{ width: '100%', padding: '0.55rem' }}
                >
                  <option value="">🌐 All Campuses (School-Wide)</option>
                  {campuses.map((c) => (
                    <option key={c.id} value={c.id}>
                      📍 {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Section 2: Target Scope */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <h3 style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--gold-glow)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              2. Target Cohort Scope
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.5rem' }}>
              {(['SCHOOL_WIDE', 'CAMPUS', 'CLASS', 'CLASS_ARM'] as FinBillingTargetType[]).map((type) => {
                const isSelected = targetType === type;
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => handleTargetTypeChange(type)}
                    style={{
                      padding: '0.65rem 0.5rem',
                      borderRadius: '8px',
                      border: isSelected ? '1px solid var(--gold-glow)' : '1px solid var(--border-subtle)',
                      background: isSelected ? 'rgba(217, 119, 6, 0.15)' : 'var(--bg-card)',
                      color: isSelected ? 'var(--gold-glow)' : 'var(--text-secondary)',
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      textAlign: 'center',
                    }}
                  >
                    {type.replace('_', ' ')}
                  </button>
                );
              })}
            </div>

            {/* Scope Parameter Picker if not school-wide */}
            {targetType === 'CAMPUS' && (
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
                  Target Campus *
                </label>
                <select
                  value={targetScopeId}
                  onChange={(e) => setTargetScopeId(e.target.value)}
                  className="input-field"
                  style={{ width: '100%', padding: '0.55rem' }}
                  required
                >
                  <option value="">Select Campus</option>
                  {campuses.map((c) => (
                    <option key={c.id} value={c.id}>
                      📍 {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {targetType === 'CLASS' && (
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
                  Target Class *
                </label>
                <select
                  id="wizard-target-class"
                  value={targetScopeId}
                  onChange={(e) => setTargetScopeId(e.target.value)}
                  className="input-field"
                  style={{ width: '100%', padding: '0.55rem' }}
                  required
                >
                  <option value="">Select Class</option>
                  {classes.map((cls) => (
                    <option key={cls.id} value={cls.id}>
                      {cls.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {targetType === 'CLASS_ARM' && (
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
                  Target Class Arm *
                </label>
                <select
                  value={targetScopeId}
                  onChange={(e) => setTargetScopeId(e.target.value)}
                  className="input-field"
                  style={{ width: '100%', padding: '0.55rem' }}
                  required
                >
                  <option value="">Select Class Arm</option>
                  {classes.flatMap((cls) =>
                    (cls.arms || []).map((arm: any) => (
                      <option key={arm.id} value={arm.id}>
                        {cls.name} — {arm.name}
                      </option>
                    ))
                  )}
                </select>
              </div>
            )}
          </div>

          {/* Section 3: Fee Structure Catalog Selection */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <h3 style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--gold-glow)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              3. Published Fee Structure
            </h3>
            <select
              id="wizard-fee-structure-select"
              value={feeStructureId}
              onChange={(e) => setFeeStructureId(e.target.value)}
              className="input-field"
              style={{ width: '100%', padding: '0.65rem' }}
              required
            >
              <option value="">Select Published Fee Structure</option>
              {filteredFeeStructures.map((fs) => (
                <option key={fs.id} value={fs.id}>
                  {fs.name} — {formatCurrency(fs.totalAmount || fs.mandatoryAmount || 0)}
                  {fs.class?.name ? ` (${fs.class.name})` : ''}
                </option>
              ))}
            </select>

            {filteredFeeStructures.length === 0 && (
              <p style={{ fontSize: '0.8rem', color: '#FBBF24' }}>
                ⚠️ No published fee structures found for this academic session and term. Create or publish a fee structure first.
              </p>
            )}

            {/* Fee Structure Summary Preview */}
            {selectedFeeStructure && (
              <div
                style={{
                  padding: '0.85rem 1rem',
                  borderRadius: '10px',
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border-subtle)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.5rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{selectedFeeStructure.name}</span>
                  <span style={{ fontWeight: 800, color: 'var(--gold-glow)', fontSize: '1.05rem' }}>
                    {formatCurrency(selectedFeeStructure.totalAmount || 0)}
                  </span>
                </div>
                <div style={{ fontSize: '0.785rem', color: 'var(--text-muted)' }}>
                  Mandatory: {formatCurrency(selectedFeeStructure.mandatoryAmount || 0)} | Optional Pool: {formatCurrency(selectedFeeStructure.optionalAmount || 0)}
                </div>
                {selectedFeeStructure.items && selectedFeeStructure.items.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginTop: '0.25rem' }}>
                    {selectedFeeStructure.items.map((item: any, idx: number) => (
                      <span
                        key={idx}
                        style={{
                          fontSize: '0.7rem',
                          padding: '2px 6px',
                          borderRadius: '4px',
                          background: 'rgba(255, 255, 255, 0.05)',
                          border: '1px solid var(--border-subtle)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {item.name}: {formatCurrency(item.amount)}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Section 4: Schedule, Idempotency & Invariants */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <h3 style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--gold-glow)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              4. Execution Dates & Safe Guards
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
                  Effective Date (Enrollment Check)
                </label>
                <input
                  id="wizard-effective-date"
                  type="date"
                  value={effectiveDate}
                  onChange={(e) => setEffectiveDate(e.target.value)}
                  className="input-field"
                  style={{ width: '100%', padding: '0.55rem' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
                  Invoice Due Date *
                </label>
                <input
                  id="wizard-due-date"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="input-field"
                  style={{ width: '100%', padding: '0.55rem' }}
                  required
                />
              </div>
            </div>

            {/* Checkbox: Replacement of voided */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginTop: '0.25rem' }}>
              <input
                id="wizard-allow-replacement"
                type="checkbox"
                checked={allowReplacementOfVoided}
                onChange={(e) => setAllowReplacementOfVoided(e.target.checked)}
                style={{ cursor: 'pointer' }}
              />
              <label htmlFor="wizard-allow-replacement" style={{ fontSize: '0.825rem', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                Allow replacement of previously voided invoices for this cohort
              </label>
            </div>

            {/* Idempotency Key */}
            <div>
              <label style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '0.2rem' }}>
                Idempotency Key (Prevents Duplicate Double Billing)
              </label>
              <input
                id="wizard-idempotency-key"
                type="text"
                value={idempotencyKey}
                onChange={(e) => setIdempotencyKey(e.target.value)}
                className="input-field"
                style={{ width: '100%', padding: '0.45rem', fontSize: '0.75rem', fontFamily: 'monospace' }}
              />
            </div>

            {/* Notes */}
            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.2rem' }}>
                Memo / Operational Notes
              </label>
              <input
                id="wizard-notes"
                type="text"
                placeholder="e.g., First term tuition billing run for 2026/2027 session"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="input-field"
                style={{ width: '100%', padding: '0.55rem', fontSize: '0.85rem' }}
              />
            </div>
          </div>

          {/* Footer Submit Buttons */}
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
              id="btn-execute-billing-run"
              type="submit"
              disabled={submitting || !feeStructureId}
              className="btn-primary"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.65rem 1.5rem',
                background: 'linear-gradient(135deg, #D97706 0%, #B45309 100%)',
                opacity: submitting || !feeStructureId ? 0.5 : 1,
                cursor: submitting || !feeStructureId ? 'not-allowed' : 'pointer',
              }}
            >
              <ShieldCheck size={16} />
              <span>{submitting ? 'Executing Run...' : 'Execute Billing Run'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

