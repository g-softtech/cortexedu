'use client';

import React, { useState, useMemo, useEffect } from 'react';
import {
  X,
  FileSpreadsheet,
  AlertCircle,
  CheckCircle2,
  AlertTriangle,
  Info,
  CornerDownLeft,
  RotateCcw
} from 'lucide-react';
import { AssessmentComponentHeader, StudentRow, CellScoreState } from './GradebookScoreMatrix';

export interface GradebookBulkScoreModalProps {
  isOpen: boolean;
  onClose: () => void;
  component: AssessmentComponentHeader | null;
  components: AssessmentComponentHeader[];
  onSelectComponent: (comp: AssessmentComponentHeader) => void;
  students: StudentRow[];
  cellMap: Record<string, CellScoreState>;
  onApplyBulkScores: (updates: Array<{
    studentId: string;
    componentId: string;
    score: number | null;
    isAbsent: boolean;
    isExempt: boolean;
  }>) => void;
  initialText?: string;
  startIndex?: number;
}

interface ParsedRow {
  studentIndex: number;
  student: StudentRow;
  rawInput: string;
  currentValueDisplay: string;
  proposedScore: number | null;
  proposedIsAbsent: boolean;
  proposedIsExempt: boolean;
  proposedDisplay: string;
  status: 'VALID' | 'SKIPPED' | 'BLANK' | 'INVALID';
  errorMessage?: string;
}

export function GradebookBulkScoreModal({
  isOpen,
  onClose,
  component,
  components,
  onSelectComponent,
  students,
  cellMap,
  onApplyBulkScores,
  initialText = '',
  startIndex = 0,
}: GradebookBulkScoreModalProps) {
  const [inputText, setInputText] = useState<string>('');
  const [overwrite, setOverwrite] = useState<boolean>(false);
  const [startIdx, setStartIdx] = useState<number>(0);
  const [fillValue, setFillValue] = useState<string>('');

  // Sync initial props on open
  useEffect(() => {
    if (isOpen) {
      setInputText(initialText || '');
      setStartIdx(startIndex >= 0 && startIndex < students.length ? startIndex : 0);
      setOverwrite(false);
      setFillValue('');
    }
  }, [isOpen, initialText, startIndex, students.length]);

  // Selected Component
  const activeComponent = component || (components.length > 0 ? components[0] : null);

  // Parse Lines into Student Mappings
  const parsedRows: ParsedRow[] = useMemo(() => {
    if (!activeComponent) return [];

    const rawLines = inputText.split(/\r?\n/);
    const maxScore = activeComponent.maxScore;

    return students.map((student, idx) => {
      const sId = student.id || student.studentId;
      const key = `${sId}:${activeComponent.id}`;
      const existingCell = cellMap[key];

      const currentDisplay = existingCell
        ? existingCell.isAbsent
          ? 'ABS'
          : existingCell.isExempt
          ? 'EXM'
          : existingCell.score !== '' && existingCell.score !== null
          ? Number(existingCell.score).toFixed(2)
          : '—'
        : '—';

      const hasExistingValue = Boolean(
        existingCell &&
        ((existingCell.score !== '' && existingCell.score !== null) ||
          existingCell.isAbsent ||
          existingCell.isExempt)
      );

      // Check if this student is within the input lines range
      if (idx < startIdx) {
        return {
          studentIndex: idx,
          student,
          rawInput: '',
          currentValueDisplay: currentDisplay,
          proposedScore: null,
          proposedIsAbsent: false,
          proposedIsExempt: false,
          proposedDisplay: '(Before start row)',
          status: 'BLANK',
        };
      }

      const lineIndex = idx - startIdx;
      if (lineIndex >= rawLines.length) {
        return {
          studentIndex: idx,
          student,
          rawInput: '',
          currentValueDisplay: currentDisplay,
          proposedScore: null,
          proposedIsAbsent: false,
          proposedIsExempt: false,
          proposedDisplay: '(No line input)',
          status: 'BLANK',
        };
      }

      const rawLine = rawLines[lineIndex];

      // Handle spreadsheet tab-separation: pick the last non-empty token
      let token = rawLine.trim();
      if (token.includes('\t')) {
        const parts = token.split('\t').map((p) => p.trim()).filter(Boolean);
        token = parts.length > 0 ? parts[parts.length - 1] : '';
      }

      // 1. Blank line -> BLANK (distinguish from 0!)
      if (token === '') {
        return {
          studentIndex: idx,
          student,
          rawInput: rawLine,
          currentValueDisplay: currentDisplay,
          proposedScore: null,
          proposedIsAbsent: false,
          proposedIsExempt: false,
          proposedDisplay: '— (Unentered)',
          status: 'BLANK',
        };
      }

      const upper = token.toUpperCase();

      // 2. Absent Token
      if (upper === 'ABS' || upper === 'A' || upper === 'ABSENT') {
        if (hasExistingValue && !overwrite) {
          return {
            studentIndex: idx,
            student,
            rawInput: rawLine,
            currentValueDisplay: currentDisplay,
            proposedScore: null,
            proposedIsAbsent: true,
            proposedIsExempt: false,
            proposedDisplay: 'ABS',
            status: 'SKIPPED',
            errorMessage: 'Already has score (enable overwrite to replace)',
          };
        }
        return {
          studentIndex: idx,
          student,
          rawInput: rawLine,
          currentValueDisplay: currentDisplay,
          proposedScore: null,
          proposedIsAbsent: true,
          proposedIsExempt: false,
          proposedDisplay: 'ABS',
          status: 'VALID',
        };
      }

      // 3. Exempt Token
      if (upper === 'EXM' || upper === 'E' || upper === 'EXEMPT') {
        if (hasExistingValue && !overwrite) {
          return {
            studentIndex: idx,
            student,
            rawInput: rawLine,
            currentValueDisplay: currentDisplay,
            proposedScore: null,
            proposedIsAbsent: false,
            proposedIsExempt: true,
            proposedDisplay: 'EXM',
            status: 'SKIPPED',
            errorMessage: 'Already has score (enable overwrite to replace)',
          };
        }
        return {
          studentIndex: idx,
          student,
          rawInput: rawLine,
          currentValueDisplay: currentDisplay,
          proposedScore: null,
          proposedIsAbsent: false,
          proposedIsExempt: true,
          proposedDisplay: 'EXM',
          status: 'VALID',
        };
      }

      // 4. Numeric Value
      const num = Number(token);
      if (isNaN(num)) {
        return {
          studentIndex: idx,
          student,
          rawInput: rawLine,
          currentValueDisplay: currentDisplay,
          proposedScore: null,
          proposedIsAbsent: false,
          proposedIsExempt: false,
          proposedDisplay: token,
          status: 'INVALID',
          errorMessage: 'Non-numeric value',
        };
      }

      if (num < 0) {
        return {
          studentIndex: idx,
          student,
          rawInput: rawLine,
          currentValueDisplay: currentDisplay,
          proposedScore: num,
          proposedIsAbsent: false,
          proposedIsExempt: false,
          proposedDisplay: token,
          status: 'INVALID',
          errorMessage: 'Score cannot be negative',
        };
      }

      if (num > maxScore) {
        return {
          studentIndex: idx,
          student,
          rawInput: rawLine,
          currentValueDisplay: currentDisplay,
          proposedScore: num,
          proposedIsAbsent: false,
          proposedIsExempt: false,
          proposedDisplay: token,
          status: 'INVALID',
          errorMessage: `Score exceeds max permitted (${maxScore})`,
        };
      }

      // Valid Numeric Score
      if (hasExistingValue && !overwrite) {
        return {
          studentIndex: idx,
          student,
          rawInput: rawLine,
          currentValueDisplay: currentDisplay,
          proposedScore: num,
          proposedIsAbsent: false,
          proposedIsExempt: false,
          proposedDisplay: num.toFixed(2),
          status: 'SKIPPED',
          errorMessage: 'Already has score (enable overwrite to replace)',
        };
      }

      return {
        studentIndex: idx,
        student,
        rawInput: rawLine,
        currentValueDisplay: currentDisplay,
        proposedScore: num,
        proposedIsAbsent: false,
        proposedIsExempt: false,
        proposedDisplay: num.toFixed(2),
        status: 'VALID',
      };
    });
  }, [students, inputText, startIdx, overwrite, activeComponent, cellMap]);

  // Status Metrics
  const validCount = parsedRows.filter((r) => r.status === 'VALID').length;
  const skippedCount = parsedRows.filter((r) => r.status === 'SKIPPED').length;
  const errorCount = parsedRows.filter((r) => r.status === 'INVALID').length;
  const blankCount = parsedRows.filter((r) => r.status === 'BLANK').length;

  // Handle Fill Blanks Helper
  const handleFillBlanks = () => {
    if (!fillValue.trim()) return;
    const lines = inputText.split(/\r?\n/);
    const updatedLines = [...lines];

    // Ensure array is sized to cover all students from startIdx
    while (updatedLines.length < students.length - startIdx) {
      updatedLines.push('');
    }

    students.forEach((student, idx) => {
      if (idx < startIdx) return;
      const lineIdx = idx - startIdx;
      const currentLine = updatedLines[lineIdx] ? updatedLines[lineIdx].trim() : '';
      const sId = student.id || student.studentId;
      const key = `${sId}:${activeComponent?.id}`;
      const existingCell = cellMap[key];
      const hasScore = Boolean(
        existingCell &&
        ((existingCell.score !== '' && existingCell.score !== null) ||
          existingCell.isAbsent ||
          existingCell.isExempt)
      );

      if (currentLine === '' && (!hasScore || overwrite)) {
        updatedLines[lineIdx] = fillValue.trim();
      }
    });

    setInputText(updatedLines.join('\n'));
  };

  // Commit Apply
  const handleApply = () => {
    if (!activeComponent || errorCount > 0 || validCount === 0) return;

    const updates = parsedRows
      .filter((r) => r.status === 'VALID' && Boolean(r.student.id || r.student.studentId))
      .map((r) => ({
        studentId: (r.student.id || r.student.studentId) as string,
        componentId: activeComponent.id,
        score: r.proposedScore,
        isAbsent: r.proposedIsAbsent,
        isExempt: r.proposedIsExempt,
      }));

    onApplyBulkScores(updates);
    onClose();
  };

  if (!isOpen || !activeComponent) return null;

  return (
    <div
      id="modal-bulk-score-entry"
      role="dialog"
      aria-modal="true"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        backgroundColor: 'rgba(10, 15, 29, 0.85)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
    >
      <div
        className="glass-panel"
        style={{
          width: '100%',
          maxWidth: '920px',
          maxHeight: '92vh',
          backgroundColor: '#0F172A',
          border: '1px solid rgba(255, 255, 255, 0.15)',
          borderRadius: '16px',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.7)',
          overflow: 'hidden',
        }}
      >
        {/* HEADER */}
        <div
          style={{
            padding: '1.25rem 1.5rem',
            borderBottom: '1px solid rgba(255, 255, 255, 0.1)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: 'linear-gradient(to right, rgba(20, 184, 166, 0.1), transparent)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <div
              style={{
                width: '38px',
                height: '38px',
                borderRadius: '10px',
                backgroundColor: 'rgba(20, 184, 166, 0.2)',
                border: '1px solid rgba(45, 212, 191, 0.35)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#2DD4BF',
              }}
            >
              <FileSpreadsheet size={20} />
            </div>
            <div>
              <h2 style={{ fontSize: '1.15rem', fontWeight: 700, color: '#F8FAFC', margin: 0 }}>
                Bulk Score Entry
              </h2>
              <p style={{ fontSize: '0.8rem', color: '#94A3B8', margin: '2px 0 0 0' }}>
                Paste or enter multiple marks with live validation, bounds enforcement, and overwrite protection
              </p>
            </div>
          </div>
          <button
            type="button"
            id="btn-bulk-close"
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#94A3B8',
              cursor: 'pointer',
              padding: '0.4rem',
              borderRadius: '8px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
            title="Close dialog"
          >
            <X size={20} />
          </button>
        </div>

        {/* BODY */}
        <div
          style={{
            padding: '1.25rem 1.5rem',
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.25rem',
            flex: 1,
          }}
        >
          {/* TOP CONTROLS GRID */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '1rem',
              background: 'rgba(30, 41, 59, 0.5)',
              padding: '1rem',
              borderRadius: '10px',
              border: '1px solid rgba(255, 255, 255, 0.08)',
            }}
          >
            {/* 1. Target Assessment Component */}
            <div>
              <label
                htmlFor="select-bulk-component"
                style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#94A3B8', marginBottom: '0.35rem' }}
              >
                Target Assessment Component
              </label>
              <select
                id="select-bulk-component"
                value={activeComponent.id}
                onChange={(e) => {
                  const comp = components.find((c) => c.id === e.target.value);
                  if (comp) onSelectComponent(comp);
                }}
                style={{
                  width: '100%',
                  padding: '0.5rem 0.75rem',
                  borderRadius: '6px',
                  backgroundColor: '#0F172A',
                  color: '#F8FAFC',
                  border: '1px solid rgba(255, 255, 255, 0.15)',
                  fontSize: '0.85rem',
                  outline: 'none',
                }}
              >
                {components.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title || c.name} (Max: {c.maxScore}, {c.weight}%)
                  </option>
                ))}
              </select>
            </div>

            {/* 2. Start Row */}
            <div>
              <label
                htmlFor="select-bulk-start-student"
                style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: '#94A3B8', marginBottom: '0.35rem' }}
              >
                Start Row / Starting Student
              </label>
              <select
                id="select-bulk-start-student"
                value={startIdx}
                onChange={(e) => setStartIdx(Number(e.target.value))}
                style={{
                  width: '100%',
                  padding: '0.5rem 0.75rem',
                  borderRadius: '6px',
                  backgroundColor: '#0F172A',
                  color: '#F8FAFC',
                  border: '1px solid rgba(255, 255, 255, 0.15)',
                  fontSize: '0.85rem',
                  outline: 'none',
                }}
              >
                {students.map((s, idx) => (
                  <option key={s.id || s.studentId} value={idx}>
                    #{idx + 1} — {s.lastName}, {s.firstName} ({s.studentNumber})
                  </option>
                ))}
              </select>
            </div>

            {/* 3. Overwrite Toggle Checkbox */}
            <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  cursor: 'pointer',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  color: overwrite ? '#FBBF24' : '#E2E8F0',
                }}
              >
                <input
                  type="checkbox"
                  id="chk-bulk-overwrite"
                  checked={overwrite}
                  onChange={(e) => setOverwrite(e.target.checked)}
                  style={{
                    width: '16px',
                    height: '16px',
                    accentColor: '#F59E0B',
                    cursor: 'pointer',
                  }}
                />
                <span>Overwrite existing scores</span>
              </label>
              <span style={{ fontSize: '0.72rem', color: '#94A3B8', marginTop: '0.2rem' }}>
                {overwrite
                  ? '⚠️ Will overwrite scores for students who already have recorded marks'
                  : '✓ Existing scores preserved; only unentered cells will be updated'}
              </span>
            </div>
          </div>

          {/* PASTE / TEXTAREA ZONE & QUICK FILL */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 280px', gap: '1rem' }}>
            {/* Multi-line Textarea */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.35rem' }}>
                <label
                  htmlFor="textarea-bulk-paste"
                  style={{ fontSize: '0.78rem', fontWeight: 700, color: '#94A3B8' }}
                >
                  Enter / Paste Scores (One per line or copy column from Excel):
                </label>
                <button
                  type="button"
                  id="btn-bulk-clear-text"
                  onClick={() => setInputText('')}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: '#64748B',
                    fontSize: '0.72rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.2rem',
                  }}
                >
                  <RotateCcw size={12} />
                  <span>Clear</span>
                </button>
              </div>
              <textarea
                id="textarea-bulk-paste"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                rows={6}
                placeholder={`18.5\n20\nABS\nEXM\n14\n(Blank lines skip student)`}
                style={{
                  width: '100%',
                  padding: '0.65rem 0.85rem',
                  borderRadius: '8px',
                  backgroundColor: '#0F172A',
                  color: '#F8FAFC',
                  border: errorCount > 0 ? '1px solid #EF4444' : '1px solid rgba(255, 255, 255, 0.18)',
                  fontFamily: 'monospace',
                  fontSize: '0.88rem',
                  lineHeight: '1.4',
                  outline: 'none',
                  resize: 'vertical',
                }}
              />
            </div>

            {/* Quick Fill Box */}
            <div
              style={{
                backgroundColor: 'rgba(30, 41, 59, 0.4)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                borderRadius: '8px',
                padding: '0.85rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.6rem',
              }}
            >
              <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#E2E8F0' }}>
                Fill Remaining Blanks
              </div>
              <p style={{ fontSize: '0.72rem', color: '#94A3B8', margin: 0 }}>
                Set a uniform score, ABS, or EXM for students who do not have scores.
              </p>
              <div style={{ display: 'flex', gap: '0.4rem' }}>
                <input
                  type="text"
                  id="input-bulk-fill-val"
                  value={fillValue}
                  onChange={(e) => setFillValue(e.target.value)}
                  placeholder="e.g. 15 or ABS"
                  style={{
                    flex: 1,
                    padding: '0.4rem 0.5rem',
                    borderRadius: '6px',
                    backgroundColor: '#0F172A',
                    color: '#FFFFFF',
                    border: '1px solid rgba(255, 255, 255, 0.15)',
                    fontSize: '0.8rem',
                    outline: 'none',
                  }}
                />
                <button
                  type="button"
                  id="btn-bulk-fill-blanks"
                  onClick={handleFillBlanks}
                  className="btn-secondary"
                  style={{
                    padding: '0.4rem 0.65rem',
                    fontSize: '0.78rem',
                    borderRadius: '6px',
                    whiteSpace: 'nowrap',
                    cursor: 'pointer',
                  }}
                >
                  Fill
                </button>
              </div>
              <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginTop: '0.2rem' }}>
                <button
                  type="button"
                  onClick={() => setFillValue('ABS')}
                  style={{
                    padding: '2px 6px',
                    fontSize: '0.68rem',
                    borderRadius: '4px',
                    backgroundColor: 'rgba(239, 68, 68, 0.15)',
                    color: '#FCA5A5',
                    border: '1px solid rgba(239, 68, 68, 0.3)',
                    cursor: 'pointer',
                  }}
                >
                  ABS
                </button>
                <button
                  type="button"
                  onClick={() => setFillValue('EXM')}
                  style={{
                    padding: '2px 6px',
                    fontSize: '0.68rem',
                    borderRadius: '4px',
                    backgroundColor: 'rgba(168, 85, 247, 0.15)',
                    color: '#D8B4FE',
                    border: '1px solid rgba(168, 85, 247, 0.3)',
                    cursor: 'pointer',
                  }}
                >
                  EXM
                </button>
                <button
                  type="button"
                  onClick={() => setFillValue(String(activeComponent.maxScore))}
                  style={{
                    padding: '2px 6px',
                    fontSize: '0.68rem',
                    borderRadius: '4px',
                    backgroundColor: 'rgba(20, 184, 166, 0.15)',
                    color: '#2DD4BF',
                    border: '1px solid rgba(45, 212, 191, 0.3)',
                    cursor: 'pointer',
                  }}
                >
                  Max ({activeComponent.maxScore})
                </button>
              </div>
            </div>
          </div>

          {/* STATUS PILL COUNTERS */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.5rem',
              padding: '0.65rem 1rem',
              borderRadius: '8px',
              backgroundColor: 'rgba(30, 41, 59, 0.7)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              fontSize: '0.8rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              <span style={{ color: '#94A3B8' }}>Total Students: <strong style={{ color: '#FFFFFF' }}>{students.length}</strong></span>
              <span id="badge-bulk-valid-count" style={{ color: '#34D399', display: 'flex', alignItems: 'center', gap: '3px' }}>
                <CheckCircle2 size={14} />
                <span>Will Apply: <strong>{validCount}</strong></span>
              </span>
              <span id="badge-bulk-skipped-count" style={{ color: '#FBBF24', display: 'flex', alignItems: 'center', gap: '3px' }}>
                <AlertTriangle size={14} />
                <span>Skipped (Has Score): <strong>{skippedCount}</strong></span>
              </span>
              <span id="badge-bulk-blank-count" style={{ color: '#64748B' }}>
                Blank: <strong>{blankCount}</strong>
              </span>
              {errorCount > 0 && (
                <span id="badge-bulk-error-count" style={{ color: '#F87171', display: 'flex', alignItems: 'center', gap: '3px', fontWeight: 700 }}>
                  <AlertCircle size={14} />
                  <span>Validation Errors: {errorCount}</span>
                </span>
              )}
            </div>
          </div>

          {/* VALIDATION ERROR BANNER */}
          {errorCount > 0 && (
            <div
              id="banner-bulk-error"
              style={{
                padding: '0.75rem 1rem',
                borderRadius: '8px',
                backgroundColor: 'rgba(239, 68, 68, 0.15)',
                border: '1px solid #EF4444',
                color: '#FCA5A5',
                fontSize: '0.82rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
              }}
            >
              <AlertCircle size={18} color="#EF4444" style={{ flexShrink: 0 }} />
              <span>
                <strong>Validation Blocked:</strong> {errorCount} entries exceed the permitted range [0, {activeComponent.maxScore}] or are non-numeric. Please correct or remove invalid lines before applying.
              </span>
            </div>
          )}

          {/* LIVE VALIDATION PREVIEW TABLE */}
          <div>
            <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#CBD5E1', marginBottom: '0.4rem' }}>
              Student Roster Mapping & Validation Preview
            </div>
            <div
              style={{
                maxHeight: '260px',
                overflowY: 'auto',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '8px',
                backgroundColor: '#1E293B',
              }}
            >
              <table
                id="table-bulk-preview"
                style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  fontSize: '0.8rem',
                  textAlign: 'left',
                }}
              >
                <thead
                  style={{
                    position: 'sticky',
                    top: 0,
                    backgroundColor: '#0F172A',
                    borderBottom: '1px solid rgba(255, 255, 255, 0.1)',
                    zIndex: 2,
                  }}
                >
                  <tr>
                    <th style={{ padding: '0.5rem 0.75rem', width: '45px', color: '#94A3B8' }}>#</th>
                    <th style={{ padding: '0.5rem 0.75rem', color: '#94A3B8' }}>Student</th>
                    <th style={{ padding: '0.5rem 0.75rem', width: '100px', color: '#94A3B8' }}>Current</th>
                    <th style={{ padding: '0.5rem 0.75rem', width: '110px', color: '#94A3B8' }}>Input</th>
                    <th style={{ padding: '0.5rem 0.75rem', width: '110px', color: '#94A3B8' }}>Proposed</th>
                    <th style={{ padding: '0.5rem 0.75rem', width: '180px', color: '#94A3B8' }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {parsedRows.map((row) => {
                    const isErr = row.status === 'INVALID';
                    const isVal = row.status === 'VALID';
                    const isSkip = row.status === 'SKIPPED';

                    return (
                      <tr
                        key={row.student.id || row.student.studentId}
                        style={{
                          borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
                          backgroundColor: isErr
                            ? 'rgba(239, 68, 68, 0.08)'
                            : isVal
                            ? 'rgba(16, 185, 129, 0.05)'
                            : 'transparent',
                        }}
                      >
                        <td style={{ padding: '0.45rem 0.75rem', color: '#64748B' }}>
                          {row.studentIndex + 1}
                        </td>
                        <td style={{ padding: '0.45rem 0.75rem', fontWeight: 600, color: '#F1F5F9' }}>
                          {row.student.lastName}, {row.student.firstName}{' '}
                          <span style={{ fontSize: '0.72rem', color: '#94A3B8', fontWeight: 400 }}>
                            ({row.student.studentNumber})
                          </span>
                        </td>
                        <td style={{ padding: '0.45rem 0.75rem', color: '#CBD5E1' }}>
                          {row.currentValueDisplay}
                        </td>
                        <td style={{ padding: '0.45rem 0.75rem', fontFamily: 'monospace', color: '#CBD5E1' }}>
                          {row.rawInput || '—'}
                        </td>
                        <td
                          style={{
                            padding: '0.45rem 0.75rem',
                            fontWeight: 700,
                            color: isErr ? '#EF4444' : isVal ? '#34D399' : '#94A3B8',
                          }}
                        >
                          {row.proposedDisplay}
                        </td>
                        <td style={{ padding: '0.45rem 0.75rem' }}>
                          {isVal ? (
                            <span
                              style={{
                                padding: '2px 6px',
                                borderRadius: '4px',
                                backgroundColor: 'rgba(16, 185, 129, 0.2)',
                                color: '#6EE7B7',
                                fontSize: '0.7rem',
                                fontWeight: 700,
                              }}
                            >
                              Will Apply
                            </span>
                          ) : isSkip ? (
                            <span
                              style={{
                                padding: '2px 6px',
                                borderRadius: '4px',
                                backgroundColor: 'rgba(245, 158, 11, 0.15)',
                                color: '#FCD34D',
                                fontSize: '0.7rem',
                                fontWeight: 600,
                              }}
                              title={row.errorMessage}
                            >
                              Preserved (Skip)
                            </span>
                          ) : isErr ? (
                            <span
                              style={{
                                padding: '2px 6px',
                                borderRadius: '4px',
                                backgroundColor: 'rgba(239, 68, 68, 0.2)',
                                color: '#FCA5A5',
                                fontSize: '0.7rem',
                                fontWeight: 700,
                              }}
                              title={row.errorMessage}
                            >
                              {row.errorMessage || 'Invalid'}
                            </span>
                          ) : (
                            <span style={{ color: '#64748B', fontSize: '0.72rem' }}>
                              Unchanged
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* FOOTER */}
        <div
          style={{
            padding: '1rem 1.5rem',
            borderTop: '1px solid rgba(255, 255, 255, 0.1)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: 'rgba(15, 23, 42, 0.8)',
          }}
        >
          <button
            type="button"
            id="btn-bulk-cancel"
            onClick={onClose}
            className="btn-secondary"
            style={{ padding: '0.5rem 1rem', fontSize: '0.85rem' }}
          >
            Cancel
          </button>
          <button
            type="button"
            id="btn-bulk-apply"
            onClick={handleApply}
            disabled={errorCount > 0 || validCount === 0}
            className="btn-primary"
            style={{
              padding: '0.55rem 1.25rem',
              fontSize: '0.85rem',
              fontWeight: 700,
              backgroundColor: errorCount > 0 || validCount === 0 ? 'rgba(20, 184, 166, 0.4)' : 'var(--teal-primary, #0D9488)',
              cursor: errorCount > 0 || validCount === 0 ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
            }}
          >
            <CheckCircle2 size={16} />
            <span>Apply {validCount} Scores</span>
          </button>
        </div>
      </div>
    </div>
  );
}
