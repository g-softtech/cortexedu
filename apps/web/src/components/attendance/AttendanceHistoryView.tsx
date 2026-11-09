'use client';

import React, { useState, useEffect } from 'react';
import { apiFetch } from '@/lib/api-client';
import type { RegisterStatus } from './AttendanceRollCallMatrix';

export interface AttendanceHistoryViewProps {
  schoolId: string;
  academicYearId: string;
  termId: string;
  classId?: string;
  classArmId?: string;
  onSelectRegister: (register: { id: string; date: string; classId: string; classArmId?: string | null }) => void;
  onViewAudit: (registerId: string) => void;
}

export function AttendanceHistoryView({
  schoolId,
  academicYearId,
  termId,
  classId,
  classArmId,
  onSelectRegister,
  onViewAudit,
}: AttendanceHistoryViewProps) {
  const [registers, setRegisters] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [statusFilter, setStatusFilter] = useState<'ALL' | RegisterStatus>('ALL');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');

  useEffect(() => {
    if (!schoolId || !academicYearId || !termId) return;

    let isMounted = true;
    setLoading(true);
    setError(null);

    const params = new URLSearchParams({
      schoolId,
      academicYearId,
      termId,
    });
    if (classId) params.append('classId', classId);
    if (classArmId) params.append('classArmId', classArmId);
    if (statusFilter !== 'ALL') params.append('status', statusFilter);
    if (startDate) params.append('startDate', startDate);
    if (endDate) params.append('endDate', endDate);

    apiFetch<any[]>(`/api/v1/attendance/registers?${params.toString()}`)
      .then((res) => {
        if (!res.success) {
          throw new Error(res.message || 'Failed to fetch registers');
        }
        if (isMounted) {
          const list = Array.isArray(res.data) ? res.data : (res.data as any)?.items || [];
          setRegisters(list);
          setLoading(false);
        }
      })
      .catch((err: any) => {
        if (isMounted) {
          setError(err.message || 'Error loading register history');
          setLoading(false);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [schoolId, academicYearId, termId, classId, classArmId, statusFilter, startDate, endDate]);

  const getStatusBadge = (status: RegisterStatus) => {
    switch (status) {
      case 'FINALIZED':
        return (
          <span
            style={{
              padding: '3px 8px',
              fontSize: '11px',
              fontWeight: 700,
              borderRadius: '4px',
              backgroundColor: 'rgba(16, 185, 129, 0.2)',
              color: '#34D399',
              border: '1px solid rgba(16, 185, 129, 0.4)',
            }}
          >
            FINALIZED
          </span>
        );
      case 'DRAFT':
        return (
          <span
            style={{
              padding: '3px 8px',
              fontSize: '11px',
              fontWeight: 700,
              borderRadius: '4px',
              backgroundColor: 'rgba(245, 158, 11, 0.2)',
              color: '#FBBF24',
              border: '1px solid rgba(245, 158, 11, 0.4)',
            }}
          >
            DRAFT
          </span>
        );
      case 'REOPENED':
        return (
          <span
            style={{
              padding: '3px 8px',
              fontSize: '11px',
              fontWeight: 700,
              borderRadius: '4px',
              backgroundColor: 'rgba(139, 92, 246, 0.2)',
              color: '#C084FC',
              border: '1px solid rgba(139, 92, 246, 0.4)',
            }}
          >
            REOPENED
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Header and Filter Controls */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '12px',
          alignItems: 'center',
          justifyContent: 'space-between',
          backgroundColor: '#1E293B',
          padding: '16px',
          borderRadius: '8px',
          border: '1px solid #334155',
        }}
      >
        <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
          <div>
            <label style={{ fontSize: '11px', color: '#94A3B8', display: 'block', marginBottom: '4px' }}>
              Status
            </label>
            <select
              value={statusFilter}
              onChange={(e: any) => setStatusFilter(e.target.value)}
              style={{
                padding: '6px 12px',
                backgroundColor: '#0F172A',
                border: '1px solid #334155',
                borderRadius: '6px',
                color: '#F8FAFC',
                fontSize: '13px',
              }}
            >
              <option value="ALL">All Statuses</option>
              <option value="FINALIZED">Finalized</option>
              <option value="DRAFT">Draft</option>
              <option value="REOPENED">Reopened</option>
            </select>
          </div>

          <div>
            <label style={{ fontSize: '11px', color: '#94A3B8', display: 'block', marginBottom: '4px' }}>
              From Date
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              style={{
                padding: '6px 10px',
                backgroundColor: '#0F172A',
                border: '1px solid #334155',
                borderRadius: '6px',
                color: '#F8FAFC',
                fontSize: '13px',
              }}
            />
          </div>

          <div>
            <label style={{ fontSize: '11px', color: '#94A3B8', display: 'block', marginBottom: '4px' }}>
              To Date
            </label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              style={{
                padding: '6px 10px',
                backgroundColor: '#0F172A',
                border: '1px solid #334155',
                borderRadius: '6px',
                color: '#F8FAFC',
                fontSize: '13px',
              }}
            />
          </div>

          {(statusFilter !== 'ALL' || startDate || endDate) && (
            <button
              onClick={() => {
                setStatusFilter('ALL');
                setStartDate('');
                setEndDate('');
              }}
              style={{
                marginTop: '16px',
                padding: '6px 12px',
                fontSize: '12px',
                color: '#94A3B8',
                background: 'none',
                border: '1px solid #475569',
                borderRadius: '6px',
                cursor: 'pointer',
              }}
            >
              Reset Filters
            </button>
          )}
        </div>

        <div style={{ fontSize: '13px', color: '#94A3B8' }}>
          Found <strong style={{ color: '#F8FAFC' }}>{registers.length}</strong> register(s)
        </div>
      </div>

      {loading && (
        <div style={{ padding: '40px', textAlign: 'center', color: '#94A3B8' }}>
          Loading historical registers...
        </div>
      )}

      {error && (
        <div
          style={{
            padding: '16px',
            backgroundColor: 'rgba(239, 68, 68, 0.1)',
            border: '1px solid #EF4444',
            borderRadius: '8px',
            color: '#FCA5A5',
          }}
        >
          {error}
        </div>
      )}

      {!loading && !error && (
        <div
          style={{
            border: '1px solid #233554',
            borderRadius: '8px',
            overflow: 'hidden',
            backgroundColor: '#0A192F',
          }}
        >
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead>
              <tr style={{ backgroundColor: '#1E293B', borderBottom: '1px solid #334155' }}>
                <th style={{ padding: '12px 16px', fontSize: '12px', color: '#94A3B8', fontWeight: 700 }}>
                  DATE
                </th>
                <th style={{ padding: '12px 16px', fontSize: '12px', color: '#94A3B8', fontWeight: 700 }}>
                  CLASS / ARM
                </th>
                <th style={{ padding: '12px 16px', fontSize: '12px', color: '#94A3B8', fontWeight: 700 }}>
                  STATUS
                </th>
                <th style={{ padding: '12px 16px', fontSize: '12px', color: '#94A3B8', fontWeight: 700 }}>
                  RECORDS
                </th>
                <th style={{ padding: '12px 16px', fontSize: '12px', color: '#94A3B8', fontWeight: 700 }}>
                  RECORDED BY
                </th>
                <th style={{ padding: '12px 16px', fontSize: '12px', color: '#94A3B8', fontWeight: 700 }}>
                  FINALIZED AT
                </th>
                <th style={{ padding: '12px 16px', fontSize: '12px', color: '#94A3B8', fontWeight: 700 }}>
                  ACTIONS
                </th>
              </tr>
            </thead>
            <tbody>
              {registers.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ padding: '40px', textAlign: 'center', color: '#64748B' }}>
                    No attendance registers match the selected filters.
                  </td>
                </tr>
              ) : (
                registers.map((reg: any) => (
                  <tr
                    key={reg.id}
                    style={{
                      borderBottom: '1px solid #1E293B',
                      transition: 'background-color 0.15s ease',
                    }}
                  >
                    <td style={{ padding: '12px 16px', fontWeight: 700, color: '#F8FAFC' }}>
                      {reg.date ? reg.date.substring(0, 10) : '—'}
                    </td>
                    <td style={{ padding: '12px 16px', color: '#E2E8F0' }}>
                      {reg.class?.name || 'Class'}{' '}
                      {reg.classArm ? (
                        <span style={{ color: '#94A3B8', fontSize: '12px' }}>({reg.classArm.name})</span>
                      ) : (
                        <span style={{ color: '#64748B', fontSize: '11px' }}>(Class-Wide)</span>
                      )}
                    </td>
                    <td style={{ padding: '12px 16px' }}>{getStatusBadge(reg.status)}</td>
                    <td style={{ padding: '12px 16px', color: '#94A3B8', fontSize: '13px' }}>
                      {reg.records?.length ?? reg._count?.records ?? '—'} students
                    </td>
                    <td style={{ padding: '12px 16px', color: '#94A3B8', fontSize: '12px' }}>
                      {reg.takenBy ? `${reg.takenBy.firstName} ${reg.takenBy.lastName}` : 'System / Auto'}
                    </td>
                    <td style={{ padding: '12px 16px', color: '#94A3B8', fontSize: '12px' }}>
                      {reg.finalizedAt ? new Date(reg.finalizedAt).toLocaleDateString() : '—'}
                    </td>
                    <td style={{ padding: '12px 16px' }}>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button
                          onClick={() =>
                            onSelectRegister({
                              id: reg.id,
                              date: reg.date ? reg.date.substring(0, 10) : '',
                              classId: reg.classId,
                              classArmId: reg.classArmId,
                            })
                          }
                          style={{
                            padding: '4px 10px',
                            fontSize: '11px',
                            fontWeight: 600,
                            borderRadius: '4px',
                            border: '1px solid #3B82F6',
                            backgroundColor: 'rgba(59, 130, 246, 0.15)',
                            color: '#60A5FA',
                            cursor: 'pointer',
                          }}
                        >
                          Open Matrix
                        </button>
                        <button
                          onClick={() => onViewAudit(reg.id)}
                          style={{
                            padding: '4px 10px',
                            fontSize: '11px',
                            fontWeight: 600,
                            borderRadius: '4px',
                            border: '1px solid #475569',
                            backgroundColor: '#1E293B',
                            color: '#CBD5E1',
                            cursor: 'pointer',
                          }}
                        >
                          Audit
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
