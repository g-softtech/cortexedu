'use client';

import React, { useState, useEffect } from 'react';
import { X, Settings, Check, AlertCircle, Info, Shield } from 'lucide-react';
import { apiFetch } from '@/lib/api-client';

interface AttendancePolicyModalProps {
  isOpen: boolean;
  schoolId: string;
  currentPolicy: 'EXCLUDE_FROM_DENOMINATOR' | 'COUNT_AS_PRESENT' | 'COUNT_AS_ABSENT';
  onClose: () => void;
  onPolicyUpdated: (newPolicy: 'EXCLUDE_FROM_DENOMINATOR' | 'COUNT_AS_PRESENT' | 'COUNT_AS_ABSENT') => void;
}

export function AttendancePolicyModal({
  isOpen,
  schoolId,
  currentPolicy,
  onClose,
  onPolicyUpdated,
}: AttendancePolicyModalProps) {
  const [selectedPolicy, setSelectedPolicy] = useState<string>(currentPolicy);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setSelectedPolicy(currentPolicy);
      setError(null);
    }
  }, [isOpen, currentPolicy]);

  if (!isOpen) return null;

  const handleSave = async () => {
    setIsSaving(true);
    setError(null);
    try {
      const res = await apiFetch('/api/v1/attendance/policy', {
        method: 'PUT',
        body: JSON.stringify({
          schoolId,
          excusedPolicy: selectedPolicy,
        }),
      });

      if (res.success && res.data) {
        onPolicyUpdated(res.data.excusedPolicy);
        onClose();
      } else {
        throw new Error(res.message || 'Failed to update policy');
      }
    } catch (err: any) {
      setError(err.message || 'Failed to update policy. Administrative authority is required.');
    } finally {
      setIsSaving(false);
    }
  };

  const policies = [
    {
      id: 'EXCLUDE_FROM_DENOMINATOR',
      name: 'Exclude Excused Days from Denominator (Recommended)',
      formula: 'Rate = (Present + Late) / (Present + Late + Absent) × 100%',
      desc: 'Excused absences do not penalize the student. The total session denominator decreases by the number of excused days.',
      example: 'Example: 18 Present, 1 Absent, 1 Excused = 18 / 19 = 94.7%',
      badge: 'Default Policy',
    },
    {
      id: 'COUNT_AS_PRESENT',
      name: 'Count Excused Days as Present',
      formula: 'Rate = (Present + Late + Excused) / Total Evaluated × 100%',
      desc: 'Excused absences count positively as attended days towards the student attendance percentage.',
      example: 'Example: 18 Present, 1 Absent, 1 Excused = 19 / 20 = 95.0%',
      badge: 'Positive Credit',
    },
    {
      id: 'COUNT_AS_ABSENT',
      name: 'Count Excused Days as Absent',
      formula: 'Rate = (Present + Late) / Total Evaluated × 100%',
      desc: 'Excused absences are tracked for records but count as non-attended in the official rate.',
      example: 'Example: 18 Present, 1 Absent, 1 Excused = 18 / 20 = 90.0%',
      badge: 'Strict Denominator',
    },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 50,
        backgroundColor: 'rgba(0, 0, 0, 0.75)',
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
          maxWidth: '620px',
          background: 'var(--bg-card)',
          border: '1px solid var(--border-card)',
          borderRadius: '16px',
          boxShadow: 'var(--shadow-card)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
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
                width: '34px',
                height: '34px',
                borderRadius: '8px',
                background: 'rgba(13, 148, 136, 0.2)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#14B8A6',
              }}
            >
              <Settings size={20} />
            </div>
            <div>
              <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                School Attendance Policy Configuration
              </h3>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Excused-Absence Calculation Basis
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
            }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Policy List */}
        <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          <div
            style={{
              padding: '0.75rem 1rem',
              borderRadius: '8px',
              background: 'rgba(59, 130, 246, 0.1)',
              border: '1px solid rgba(59, 130, 246, 0.2)',
              color: '#93C5FD',
              fontSize: '0.8rem',
              display: 'flex',
              gap: '0.5rem',
              alignItems: 'center',
            }}
          >
            <Info size={16} style={{ flexShrink: 0 }} />
            <span>
              This policy governs how excused absences contribute to student attendance percentages in analytics, summaries, and published report cards.
            </span>
          </div>

          {policies.map((p) => {
            const isSelected = selectedPolicy === p.id;
            return (
              <label
                key={p.id}
                style={{
                  display: 'flex',
                  gap: '1rem',
                  padding: '1rem',
                  borderRadius: '12px',
                  background: isSelected ? 'rgba(217, 119, 6, 0.12)' : 'var(--bg-input)',
                  border: isSelected ? '1px solid #D97706' : '1px solid var(--border-subtle)',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                <input
                  type="radio"
                  name="excusedPolicy"
                  value={p.id}
                  checked={isSelected}
                  onChange={() => setSelectedPolicy(p.id)}
                  style={{ marginTop: '0.25rem', accentColor: '#D97706' }}
                />
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.4rem' }}>
                    <span style={{ fontWeight: 700, fontSize: '0.9rem', color: isSelected ? '#FDE68A' : 'var(--text-primary)' }}>
                      {p.name}
                    </span>
                    <span
                      style={{
                        fontSize: '0.7rem',
                        fontWeight: 600,
                        padding: '0.15rem 0.5rem',
                        borderRadius: '10px',
                        background: isSelected ? 'rgba(217, 119, 6, 0.25)' : 'rgba(255, 255, 255, 0.05)',
                        color: isSelected ? '#F59E0B' : 'var(--text-muted)',
                      }}
                    >
                      {p.badge}
                    </span>
                  </div>
                  <code style={{ fontSize: '0.75rem', color: '#6EE7B7', background: 'rgba(0, 0, 0, 0.3)', padding: '0.2rem 0.5rem', borderRadius: '4px', width: 'fit-content' }}>
                    {p.formula}
                  </code>
                  <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', lineHeight: 1.35 }}>
                    {p.desc}
                  </p>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                    {p.example}
                  </span>
                </div>
              </label>
            );
          })}

          {error && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#F87171', fontSize: '0.8rem', marginTop: '0.3rem' }}>
              <AlertCircle size={14} />
              <span>{error}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div style={{ padding: '1rem 1.5rem', borderTop: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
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
            type="button"
            onClick={handleSave}
            disabled={isSaving || selectedPolicy === currentPolicy}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.5rem 1.25rem',
              borderRadius: '8px',
              background: selectedPolicy !== currentPolicy ? 'linear-gradient(135deg, #D97706 0%, #B45309 100%)' : 'rgba(217, 119, 6, 0.4)',
              border: 'none',
              color: '#FFFFFF',
              fontSize: '0.85rem',
              fontWeight: 600,
              cursor: selectedPolicy !== currentPolicy && !isSaving ? 'pointer' : 'not-allowed',
            }}
          >
            <Check size={16} />
            <span>{isSaving ? 'Saving...' : 'Apply Policy'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

