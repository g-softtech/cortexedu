'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { usePortal } from '@/context/portal-context';
import { apiFetch } from '@/lib/api-client';
import {
  CalendarCheck2,
  CheckCircle2,
  XCircle,
  Clock,
  AlertCircle,
  Filter,
  RefreshCw,
  ShieldCheck,
  Calendar,
  Layers,
} from 'lucide-react';

interface AttendanceSummary {
  totalSessions: number;
  presentCount: number;
  absentCount: number;
  lateCount: number;
  excusedCount: number;
  attendancePercentage: number | null;
}

interface AttendanceRecordItem {
  id: string;
  date: string;
  status: 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED';
  excuseReason?: string | null;
  isFinalized: boolean;
}

interface AttendanceResponse {
  studentId: string;
  summary: AttendanceSummary;
  records: AttendanceRecordItem[];
}

export default function GuardianAttendancePage() {
  const {
    activeContext,
    selectedWardId,
    selectedWard,
    setSelectedWardId,
  } = usePortal();

  const [attendanceData, setAttendanceData] = useState<AttendanceResponse | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const wards = activeContext?.guardianData?.wards || [];
  const currentWardId = selectedWardId || wards[0]?.wardId;

  const fetchAttendance = useCallback(async (wardId: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await apiFetch<AttendanceResponse>(
        `api/v1/portal/guardian/wards/${wardId}/attendance`
      );
      if (res.success && res.data) {
        setAttendanceData(res.data);
      } else {
        setError(res.message || 'Failed to retrieve finalized attendance records');
      }
    } catch (err: any) {
      setError(err.message || 'Error connecting to attendance service');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (currentWardId) {
      fetchAttendance(currentWardId);
    }
  }, [currentWardId, fetchAttendance]);

  const summary = attendanceData?.summary;
  const rawRecords = attendanceData?.records || [];

  const filteredRecords = useMemo(() => {
    if (statusFilter === 'ALL') return rawRecords;
    return rawRecords.filter((r) => r.status === statusFilter);
  }, [rawRecords, statusFilter]);

  return (
    <div className="guardian-attendance-view">
      <div className="portal-page-header">
        <div className="portal-page-title-group">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
            <Link href="/portal/guardian" className="text-secondary" style={{ textDecoration: 'none', fontSize: '0.85rem' }}>
              &larr; Overview
            </Link>
          </div>
          <h1>Finalized Attendance History</h1>
          <p>
            Official school attendance registers for {selectedWard?.firstName || 'Ward'} •{' '}
            Finalized and sealed records only
          </p>
        </div>

        {currentWardId && (
          <button
            onClick={() => fetchAttendance(currentWardId)}
            disabled={isLoading}
            className="btn-secondary"
            style={{ width: 'auto', padding: '0.5rem 1rem' }}
          >
            <RefreshCw size={15} className={isLoading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
        )}
      </div>

      {/* Child Switcher Pills */}
      {wards.length > 1 && (
        <div className="ward-pills-bar" style={{ marginBottom: '1.5rem' }}>
          {wards.map((w) => {
            const isSelected = w.wardId === currentWardId;
            return (
              <button
                key={w.wardId}
                id={`attendance-ward-pill-${w.wardId}`}
                onClick={() => setSelectedWardId(w.wardId)}
                className={`ward-pill-card ${isSelected ? 'selected' : ''}`}
              >
                <div className="pill-avatar">{w.firstName[0]}</div>
                <div className="ward-pill-details">
                  <span className="ward-pill-name">{w.firstName} {w.lastName}</span>
                  <span className="ward-pill-meta">{w.enrollment?.class?.name || 'Class Assigned'}</span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Attendance KPI Metrics */}
      <section className="metrics-grid" aria-label="Attendance KPI Summary">
        <div className="metric-card teal glass-panel">
          <div className="metric-card-header">
            <span className="metric-label">Attendance Rate</span>
            <div className="metric-icon-box">
              <CalendarCheck2 size={18} className="text-teal" />
            </div>
          </div>
          <div className="metric-card-body">
            <div className="metric-value">
              {summary && summary.totalSessions > 0 && summary.attendancePercentage !== null
                ? `${summary.attendancePercentage}%`
                : 'N/A'}
            </div>
            <div className="metric-subtext">
              <span>{summary?.totalSessions ?? 0} Recorded Sessions</span>
            </div>
          </div>
        </div>

        <div className="metric-card emerald glass-panel">
          <div className="metric-card-header">
            <span className="metric-label">Present Days</span>
            <div className="metric-icon-box">
              <CheckCircle2 size={18} className="text-emerald" />
            </div>
          </div>
          <div className="metric-card-body">
            <div className="metric-value">{summary?.presentCount ?? 0}</div>
            <div className="metric-subtext">
              <span>Confirmed in attendance</span>
            </div>
          </div>
        </div>

        <div className="metric-card danger glass-panel">
          <div className="metric-card-header">
            <span className="metric-label">Absent Days</span>
            <div className="metric-icon-box">
              <XCircle size={18} className="text-danger" />
            </div>
          </div>
          <div className="metric-card-body">
            <div className="metric-value">{summary?.absentCount ?? 0}</div>
            <div className="metric-subtext">
              <span>Unexcused absences</span>
            </div>
          </div>
        </div>

        <div className="metric-card gold glass-panel">
          <div className="metric-card-header">
            <span className="metric-label">Late / Excused</span>
            <div className="metric-icon-box">
              <Clock size={18} className="text-gold" />
            </div>
          </div>
          <div className="metric-card-body">
            <div className="metric-value">
              {(summary?.lateCount ?? 0) + (summary?.excusedCount ?? 0)}
            </div>
            <div className="metric-subtext">
              <span>
                {summary?.lateCount ?? 0} Late • {summary?.excusedCount ?? 0} Excused
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Finalized Register Quality Assurance Notice */}
      <div style={{
        padding: '0.85rem 1.25rem',
        borderRadius: '10px',
        background: 'rgba(13, 148, 136, 0.1)',
        border: '1px solid rgba(13, 148, 136, 0.25)',
        display: 'flex',
        alignItems: 'center',
        gap: '0.75rem',
        marginBottom: '1.5rem',
        fontSize: '0.85rem',
      }}>
        <ShieldCheck size={18} className="text-teal" />
        <span>
          <strong>Authoritative Integrity Guarantee:</strong> In compliance with SchoolOS attendance architecture, only finalized and signed attendance registers are reflected here. Pending teacher draft registers are omitted.
        </span>
      </div>

      {/* Filter and Records Table */}
      <section className="glass-panel" style={{ padding: '1.5rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '1rem' }}>
          <h3 style={{ fontSize: '1.15rem', fontWeight: 700 }}>
            Session Register History ({filteredRecords.length})
          </h3>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Filter size={15} className="text-secondary" />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="header-role-switcher-btn"
              style={{ padding: '0.35rem 0.75rem', fontSize: '0.85rem' }}
            >
              <option value="ALL">All Attendance Statuses</option>
              <option value="PRESENT">Present</option>
              <option value="ABSENT">Absent</option>
              <option value="LATE">Late</option>
              <option value="EXCUSED">Excused</option>
            </select>
          </div>
        </div>

        {filteredRecords.length > 0 ? (
          <div className="portal-table-container">
            <table className="portal-table">
              <thead>
                <tr>
                  <th>Session Date</th>
                  <th>Attendance Status</th>
                  <th>Remarks / Excuse</th>
                  <th>Register Authority</th>
                </tr>
              </thead>
              <tbody>
                {filteredRecords.map((record) => {
                  let pillClass = 'neutral';
                  if (record.status === 'PRESENT') pillClass = 'success';
                  else if (record.status === 'ABSENT') pillClass = 'danger';
                  else if (record.status === 'LATE' || record.status === 'EXCUSED') pillClass = 'warning';

                  return (
                    <tr key={record.id}>
                      <td style={{ fontWeight: 600 }}>
                        {new Date(record.date).toLocaleDateString(undefined, {
                          weekday: 'short',
                          year: 'numeric',
                          month: 'short',
                          day: 'numeric',
                        })}
                      </td>
                      <td>
                        <span className={`status-pill ${pillClass}`}>
                          {record.status}
                        </span>
                      </td>
                      <td style={{ color: 'var(--text-secondary)' }}>
                        {record.excuseReason || 'Standard Roll Call'}
                      </td>
                      <td>
                        <span className="status-pill success" style={{ fontSize: '0.7rem' }}>
                          <ShieldCheck size={12} /> Finalized
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-secondary)' }}>
            <CalendarCheck2 size={36} className="text-muted" style={{ margin: '0 auto 0.75rem auto' }} />
            <p style={{ fontWeight: 600 }}>
              {summary?.totalSessions === 0 ? 'No finalized attendance records yet.' : 'No attendance records found for this filter.'}
            </p>
            <p style={{ fontSize: '0.825rem', marginTop: '0.25rem' }}>
              Finalized daily registers will appear as roll-call sessions are completed and locked by class teachers.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
