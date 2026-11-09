'use client';

import React, { useState, useMemo } from 'react';
import {
  CheckCircle2,
  XCircle,
  Clock,
  FileText,
  AlertCircle,
  HelpCircle,
  Search,
  Check,
  RotateCcw,
  Save,
  Lock,
  Unlock,
  History,
  Shield,
  Edit2,
  Users,
} from 'lucide-react';
import { AttendanceAutosavePill, AttendanceSaveStatus } from './AttendanceAutosavePill';
import { AttendanceExcuseModal } from './AttendanceExcuseModal';
import { AttendanceReopenModal } from './AttendanceReopenModal';
import { AttendanceAuditModal, AuditLogEntry } from './AttendanceAuditModal';

export type AttendanceItemStatus = 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED' | 'UNMARKED';
export type ExcusedAbsencePolicy = 'EXCLUDE_FROM_DENOMINATOR' | 'COUNT_AS_PRESENT' | 'COUNT_AS_ABSENT';
export type RegisterStatus = 'DRAFT' | 'FINALIZED' | 'REOPENED' | 'NOT_CREATED';

export interface StudentRowItem {
  studentId: string;
  enrollmentId: string;
  studentNumber: string;
  firstName: string;
  lastName: string;
  gender: string;
  status: AttendanceItemStatus;
  excuseReason?: string | null;
  notes?: string | null;
}

interface AttendanceRollCallMatrixProps {
  students: StudentRowItem[];
  registerId: string | null;
  registerStatus: 'DRAFT' | 'FINALIZED' | 'REOPENED' | 'NOT_CREATED';
  registerDate: string;
  classNameStr: string;
  saveStatus: AttendanceSaveStatus;
  saveError: string | null;
  isAdmin: boolean;
  isTeacher: boolean;
  auditLogs: AuditLogEntry[];
  onStatusChange: (studentId: string, status: AttendanceItemStatus, excuseReason?: string | null) => void;
  onBulkMark: (status: AttendanceItemStatus) => void;
  onSaveDraft: () => Promise<void>;
  onFinalize: () => Promise<void>;
  onReopen: (reason: string) => Promise<void>;
  onRefreshAuditLogs?: () => Promise<void>;
}

export function AttendanceRollCallMatrix({
  students,
  registerId,
  registerStatus,
  registerDate,
  classNameStr,
  saveStatus,
  saveError,
  isAdmin,
  isTeacher,
  auditLogs,
  onStatusChange,
  onBulkMark,
  onSaveDraft,
  onFinalize,
  onReopen,
  onRefreshAuditLogs,
}: AttendanceRollCallMatrixProps) {
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | AttendanceItemStatus>('ALL');
  const [excuseModalStudent, setExcuseModalStudent] = useState<StudentRowItem | null>(null);
  const [isReopenModalOpen, setIsReopenModalOpen] = useState<boolean>(false);
  const [isAuditModalOpen, setIsAuditModalOpen] = useState<boolean>(false);
  const [isFinalizing, setIsFinalizing] = useState<boolean>(false);
  const [finalizeError, setFinalizeError] = useState<string | null>(null);

  const isLocked = registerStatus === 'FINALIZED';

  // Counts and completeness statistics
  const stats = useMemo(() => {
    let present = 0;
    let absent = 0;
    let late = 0;
    let excused = 0;
    let unmarked = 0;

    for (const s of students) {
      if (s.status === 'PRESENT') present++;
      else if (s.status === 'ABSENT') absent++;
      else if (s.status === 'LATE') late++;
      else if (s.status === 'EXCUSED') excused++;
      else unmarked++;
    }

    const marked = present + absent + late + excused;
    const total = students.length;
    const completenessPercent = total > 0 ? Math.round((marked / total) * 100) : 0;
    const isComplete = unmarked === 0 && total > 0;

    return {
      total,
      marked,
      unmarked,
      present,
      absent,
      late,
      excused,
      completenessPercent,
      isComplete,
    };
  }, [students]);

  // Filtered student list
  const filteredStudents = useMemo(() => {
    return students.filter((s) => {
      const matchesSearch =
        searchQuery === '' ||
        s.firstName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.lastName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        s.studentNumber.toLowerCase().includes(searchQuery.toLowerCase());

      const matchesStatus = statusFilter === 'ALL' || s.status === statusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [students, searchQuery, statusFilter]);

  const handleStatusClick = (student: StudentRowItem, newStatus: AttendanceItemStatus) => {
    if (isLocked) return;

    if (newStatus === 'EXCUSED') {
      // Open excuse reason modal
      setExcuseModalStudent(student);
    } else {
      onStatusChange(student.studentId, newStatus, null);
    }
  };

  const handleExcuseSaved = (reason: string) => {
    if (excuseModalStudent) {
      onStatusChange(excuseModalStudent.studentId, 'EXCUSED', reason);
      setExcuseModalStudent(null);
    }
  };

  const handleFinalizeClick = async () => {
    if (!stats.isComplete) {
      setFinalizeError(`Cannot finalize register: ${stats.unmarked} student(s) remain UNMARKED. Every eligible student must have an explicit status.`);
      return;
    }

    setIsFinalizing(true);
    setFinalizeError(null);
    try {
      await onFinalize();
    } catch (err: any) {
      setFinalizeError(err.message || 'Failed to finalize register.');
    } finally {
      setIsFinalizing(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Top Banner / Status Overview Card */}
      <div
        style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border-card)',
          borderRadius: '16px',
          padding: '1.25rem 1.5rem',
          boxShadow: 'var(--shadow-card)',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <div
              style={{
                width: '42px',
                height: '42px',
                borderRadius: '12px',
                background: isLocked ? 'rgba(16, 185, 129, 0.2)' : 'rgba(217, 119, 6, 0.2)',
                border: isLocked ? '1px solid rgba(16, 185, 129, 0.4)' : '1px solid rgba(245, 158, 11, 0.4)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: isLocked ? '#10B981' : '#F59E0B',
              }}
            >
              {isLocked ? <Lock size={22} /> : <Unlock size={22} />}
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <h2 style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                  Daily Roll-Call Matrix
                </h2>
                <span
                  style={{
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    padding: '0.2rem 0.6rem',
                    borderRadius: '12px',
                    background:
                      registerStatus === 'FINALIZED'
                        ? 'rgba(16, 185, 129, 0.2)'
                        : registerStatus === 'REOPENED'
                        ? 'rgba(249, 115, 22, 0.2)'
                        : registerStatus === 'DRAFT'
                        ? 'rgba(59, 130, 246, 0.2)'
                        : 'rgba(148, 163, 184, 0.15)',
                    color:
                      registerStatus === 'FINALIZED'
                        ? '#34D399'
                        : registerStatus === 'REOPENED'
                        ? '#FB923C'
                        : registerStatus === 'DRAFT'
                        ? '#93C5FD'
                        : '#94A3B8',
                    border:
                      registerStatus === 'FINALIZED'
                        ? '1px solid rgba(16, 185, 129, 0.4)'
                        : registerStatus === 'REOPENED'
                        ? '1px solid rgba(249, 115, 22, 0.4)'
                        : '1px solid var(--border-subtle)',
                  }}
                >
                  {registerStatus === 'FINALIZED'
                    ? 'FINALIZED'
                    : registerStatus === 'REOPENED'
                    ? 'REOPENED'
                    : registerStatus === 'DRAFT'
                    ? 'DRAFT'
                    : 'NEW REGISTER'}
                </span>
              </div>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                {classNameStr} — Date: <strong>{registerDate}</strong>
              </p>
            </div>
          </div>

          {/* Action Tools & Save status */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <AttendanceAutosavePill
              status={saveStatus}
              errorMessage={saveError}
              onRetry={onSaveDraft}
            />

            {registerId && (
              <button
                type="button"
                onClick={() => {
                  if (onRefreshAuditLogs) onRefreshAuditLogs();
                  setIsAuditModalOpen(true);
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  padding: '0.4rem 0.8rem',
                  borderRadius: '8px',
                  background: 'var(--bg-input)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--text-secondary)',
                  fontSize: '0.8rem',
                  cursor: 'pointer',
                  fontWeight: 500,
                }}
              >
                <History size={14} />
                <span>Audit Trail ({auditLogs.length})</span>
              </button>
            )}

            {isLocked && isAdmin && (
              <button
                type="button"
                onClick={() => setIsReopenModalOpen(true)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  padding: '0.45rem 0.9rem',
                  borderRadius: '8px',
                  background: 'rgba(245, 158, 11, 0.15)',
                  border: '1px solid rgba(245, 158, 11, 0.4)',
                  color: '#F59E0B',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <Unlock size={14} />
                <span>Reopen Register</span>
              </button>
            )}

            {!isLocked && (
              <>
                <button
                  type="button"
                  onClick={onSaveDraft}
                  disabled={saveStatus === 'SAVING'}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    padding: '0.45rem 0.9rem',
                    borderRadius: '8px',
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-subtle)',
                    color: 'var(--text-primary)',
                    fontSize: '0.8rem',
                    fontWeight: 600,
                    cursor: saveStatus === 'SAVING' ? 'not-allowed' : 'pointer',
                  }}
                >
                  <Save size={14} />
                  <span>Save Draft</span>
                </button>

                <button
                  type="button"
                  onClick={handleFinalizeClick}
                  disabled={isFinalizing || !stats.isComplete}
                  title={!stats.isComplete ? 'All students must be marked before finalizing' : undefined}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    padding: '0.45rem 1.1rem',
                    borderRadius: '8px',
                    background: stats.isComplete
                      ? 'linear-gradient(135deg, #10B981 0%, #059669 100%)'
                      : 'rgba(16, 185, 129, 0.25)',
                    border: 'none',
                    color: '#FFFFFF',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    cursor: stats.isComplete && !isFinalizing ? 'pointer' : 'not-allowed',
                    boxShadow: stats.isComplete ? '0 4px 12px rgba(16, 185, 129, 0.3)' : 'none',
                    opacity: stats.isComplete ? 1 : 0.6,
                  }}
                >
                  <Lock size={14} />
                  <span>{isFinalizing ? 'Finalizing...' : 'Finalize Register'}</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Completeness & Statistics Breakdown Row */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
            gap: '0.75rem',
            paddingTop: '0.5rem',
            borderTop: '1px solid var(--border-subtle)',
          }}
        >
          <div style={{ background: 'var(--bg-input)', padding: '0.6rem 0.85rem', borderRadius: '10px', border: '1px solid var(--border-subtle)' }}>
            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'block' }}>Total Eligible</span>
            <strong style={{ fontSize: '1.15rem', color: 'var(--text-primary)' }}>{stats.total}</strong>
          </div>
          <div style={{ background: 'rgba(16, 185, 129, 0.08)', padding: '0.6rem 0.85rem', borderRadius: '10px', border: '1px solid rgba(16, 185, 129, 0.2)' }}>
            <span style={{ fontSize: '0.72rem', color: '#34D399', display: 'block' }}>Present</span>
            <strong style={{ fontSize: '1.15rem', color: '#10B981' }}>{stats.present}</strong>
          </div>
          <div style={{ background: 'rgba(245, 158, 11, 0.08)', padding: '0.6rem 0.85rem', borderRadius: '10px', border: '1px solid rgba(245, 158, 11, 0.2)' }}>
            <span style={{ fontSize: '0.72rem', color: '#FDE68A', display: 'block' }}>Late</span>
            <strong style={{ fontSize: '1.15rem', color: '#F59E0B' }}>{stats.late}</strong>
          </div>
          <div style={{ background: 'rgba(239, 68, 68, 0.08)', padding: '0.6rem 0.85rem', borderRadius: '10px', border: '1px solid rgba(239, 68, 68, 0.2)' }}>
            <span style={{ fontSize: '0.72rem', color: '#FCA5A5', display: 'block' }}>Absent</span>
            <strong style={{ fontSize: '1.15rem', color: '#EF4444' }}>{stats.absent}</strong>
          </div>
          <div style={{ background: 'rgba(59, 130, 246, 0.08)', padding: '0.6rem 0.85rem', borderRadius: '10px', border: '1px solid rgba(59, 130, 246, 0.2)' }}>
            <span style={{ fontSize: '0.72rem', color: '#93C5FD', display: 'block' }}>Excused</span>
            <strong style={{ fontSize: '1.15rem', color: '#3B82F6' }}>{stats.excused}</strong>
          </div>
          <div
            style={{
              background: stats.unmarked > 0 ? 'rgba(239, 68, 68, 0.12)' : 'rgba(148, 163, 184, 0.08)',
              padding: '0.6rem 0.85rem',
              borderRadius: '10px',
              border: stats.unmarked > 0 ? '1px dashed #EF4444' : '1px solid var(--border-subtle)',
            }}
          >
            <span style={{ fontSize: '0.72rem', color: stats.unmarked > 0 ? '#F87171' : 'var(--text-muted)', display: 'block' }}>
              Unmarked (Draft)
            </span>
            <strong style={{ fontSize: '1.15rem', color: stats.unmarked > 0 ? '#EF4444' : 'var(--text-muted)' }}>
              {stats.unmarked}
            </strong>
          </div>
        </div>

        {/* Progress Bar & Incomplete warning */}
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: 'var(--text-secondary)', marginBottom: '0.3rem' }}>
            <span>Completeness Progress: {stats.marked} of {stats.total} marked</span>
            <span style={{ fontWeight: 700, color: stats.isComplete ? '#10B981' : '#F59E0B' }}>
              {stats.completenessPercent}%
            </span>
          </div>
          <div style={{ height: '6px', background: 'rgba(255, 255, 255, 0.08)', borderRadius: '3px', overflow: 'hidden' }}>
            <div
              style={{
                height: '100%',
                width: `${stats.completenessPercent}%`,
                background: stats.isComplete
                  ? '#10B981'
                  : 'linear-gradient(90deg, #F59E0B 0%, #10B981 100%)',
                borderRadius: '3px',
                transition: 'width 0.3s ease',
              }}
            />
          </div>
        </div>

        {/* Warning when finalization is blocked */}
        {!isLocked && stats.unmarked > 0 && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              fontSize: '0.8rem',
              color: '#FDE68A',
              background: 'rgba(245, 158, 11, 0.1)',
              padding: '0.5rem 0.75rem',
              borderRadius: '8px',
              border: '1px solid rgba(245, 158, 11, 0.25)',
            }}
          >
            <AlertCircle size={15} style={{ flexShrink: 0 }} />
            <span>
              <strong>Draft State:</strong> {stats.unmarked} student(s) remain unmarked. Finalization requires all eligible students to have an explicitly recorded status.
            </span>
          </div>
        )}

        {finalizeError && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              fontSize: '0.8rem',
              color: '#FCA5A5',
              background: 'rgba(239, 68, 68, 0.12)',
              padding: '0.5rem 0.75rem',
              borderRadius: '8px',
              border: '1px solid rgba(239, 68, 68, 0.3)',
            }}
          >
            <AlertCircle size={15} style={{ flexShrink: 0 }} />
            <span>{finalizeError}</span>
          </div>
        )}
      </div>

      {/* Toolbar: Search, Filters, and Bulk Actions */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flex: 1, minWidth: '260px', maxWidth: '420px' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              background: 'var(--bg-input)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '8px',
              padding: '0.45rem 0.75rem',
              width: '100%',
            }}
          >
            <Search size={15} color="var(--text-muted)" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter students by name or number..."
              style={{
                background: 'transparent',
                border: 'none',
                outline: 'none',
                color: 'var(--text-primary)',
                fontSize: '0.82rem',
                width: '100%',
              }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 0 }}
              >
                ✕
              </button>
            )}
          </div>
        </div>

        {/* Filter Pills */}
        <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
          {(['ALL', 'UNMARKED', 'PRESENT', 'ABSENT', 'LATE', 'EXCUSED'] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setStatusFilter(f)}
              style={{
                fontSize: '0.75rem',
                padding: '0.3rem 0.65rem',
                borderRadius: '8px',
                border: statusFilter === f ? '1px solid #D97706' : '1px solid var(--border-subtle)',
                background: statusFilter === f ? 'rgba(217, 119, 6, 0.2)' : 'var(--bg-input)',
                color: statusFilter === f ? '#FDE68A' : 'var(--text-secondary)',
                fontWeight: statusFilter === f ? 700 : 500,
                cursor: 'pointer',
              }}
            >
              {f === 'ALL' ? `All (${students.length})` : f}
            </button>
          ))}
        </div>

        {/* Quick Bulk Marking Actions */}
        {!isLocked && (
          <div style={{ display: 'flex', gap: '0.4rem' }}>
            <button
              type="button"
              onClick={() => onBulkMark('PRESENT')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                padding: '0.35rem 0.75rem',
                borderRadius: '8px',
                background: 'rgba(16, 185, 129, 0.15)',
                border: '1px solid rgba(16, 185, 129, 0.3)',
                color: '#34D399',
                fontSize: '0.75rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <Check size={13} />
              <span>Mark All Present</span>
            </button>
            <button
              type="button"
              onClick={() => onBulkMark('UNMARKED')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                padding: '0.35rem 0.75rem',
                borderRadius: '8px',
                background: 'rgba(148, 163, 184, 0.1)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--text-muted)',
                fontSize: '0.75rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              <RotateCcw size={13} />
              <span>Clear to Unmarked</span>
            </button>
          </div>
        )}
      </div>

      {/* Roster Table Card */}
      <div
        style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border-card)',
          borderRadius: '16px',
          boxShadow: 'var(--shadow-card)',
          overflow: 'hidden',
        }}
      >
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
            <thead>
              <tr
                style={{
                  background: 'var(--bg-table-header)',
                  borderBottom: '1px solid var(--border-subtle)',
                  color: 'var(--text-secondary)',
                  fontSize: '0.75rem',
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                }}
              >
                <th style={{ padding: '0.85rem 1rem', width: '50px' }}>#</th>
                <th style={{ padding: '0.85rem 1rem' }}>Student</th>
                <th style={{ padding: '0.85rem 1rem' }}>Student ID</th>
                <th style={{ padding: '0.85rem 1rem' }}>Gender</th>
                <th style={{ padding: '0.85rem 1rem', minWidth: '320px' }}>Mark Attendance Status</th>
                <th style={{ padding: '0.85rem 1rem' }}>Documentation / Excuse</th>
              </tr>
            </thead>
            <tbody>
              {filteredStudents.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-muted)' }}>
                    <Users size={32} style={{ margin: '0 auto 0.5rem auto', opacity: 0.5 }} />
                    <p style={{ fontWeight: 600 }}>No students found matching current filter.</p>
                  </td>
                </tr>
              ) : (
                filteredStudents.map((student, idx) => {
                  const isUnmarked = student.status === 'UNMARKED';
                  const isExcused = student.status === 'EXCUSED';

                  return (
                    <tr
                      key={student.studentId}
                      style={{
                        borderBottom: '1px solid var(--border-subtle)',
                        backgroundColor: isUnmarked
                          ? 'rgba(245, 158, 11, 0.02)'
                          : 'transparent',
                        transition: 'background-color 0.15s ease',
                      }}
                    >
                      <td style={{ padding: '0.85rem 1rem', color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                        {idx + 1}
                      </td>
                      <td style={{ padding: '0.85rem 1rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                          <div
                            style={{
                              width: '32px',
                              height: '32px',
                              borderRadius: '50%',
                              background: 'rgba(217, 119, 6, 0.15)',
                              color: '#F59E0B',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontWeight: 700,
                              fontSize: '0.75rem',
                              flexShrink: 0,
                            }}
                          >
                            {student.firstName[0]}
                            {student.lastName[0]}
                          </div>
                          <div>
                            <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                              {student.lastName}, {student.firstName}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)', fontSize: '0.8rem' }}>
                        <code>{student.studentNumber}</code>
                      </td>
                      <td style={{ padding: '0.85rem 1rem', color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                        {student.gender}
                      </td>

                      {/* Status Selector Buttons */}
                      <td style={{ padding: '0.85rem 1rem' }}>
                        <div style={{ display: 'inline-flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                          {/* Present Button */}
                          <button
                            type="button"
                            disabled={isLocked}
                            onClick={() => handleStatusClick(student, 'PRESENT')}
                            style={{
                              padding: '0.35rem 0.65rem',
                              borderRadius: '6px',
                              border: student.status === 'PRESENT' ? '1px solid #10B981' : '1px solid var(--border-subtle)',
                              background: student.status === 'PRESENT' ? '#10B981' : 'var(--bg-input)',
                              color: student.status === 'PRESENT' ? '#FFFFFF' : '#34D399',
                              fontSize: '0.75rem',
                              fontWeight: 700,
                              cursor: isLocked ? 'not-allowed' : 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.3rem',
                              transition: 'all 0.1s ease',
                              opacity: isLocked && student.status !== 'PRESENT' ? 0.4 : 1,
                            }}
                          >
                            <CheckCircle2 size={13} />
                            <span>Present</span>
                          </button>

                          {/* Absent Button */}
                          <button
                            type="button"
                            disabled={isLocked}
                            onClick={() => handleStatusClick(student, 'ABSENT')}
                            style={{
                              padding: '0.35rem 0.65rem',
                              borderRadius: '6px',
                              border: student.status === 'ABSENT' ? '1px solid #EF4444' : '1px solid var(--border-subtle)',
                              background: student.status === 'ABSENT' ? '#EF4444' : 'var(--bg-input)',
                              color: student.status === 'ABSENT' ? '#FFFFFF' : '#FCA5A5',
                              fontSize: '0.75rem',
                              fontWeight: 700,
                              cursor: isLocked ? 'not-allowed' : 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.3rem',
                              transition: 'all 0.1s ease',
                              opacity: isLocked && student.status !== 'ABSENT' ? 0.4 : 1,
                            }}
                          >
                            <XCircle size={13} />
                            <span>Absent</span>
                          </button>

                          {/* Late Button */}
                          <button
                            type="button"
                            disabled={isLocked}
                            onClick={() => handleStatusClick(student, 'LATE')}
                            style={{
                              padding: '0.35rem 0.65rem',
                              borderRadius: '6px',
                              border: student.status === 'LATE' ? '1px solid #F59E0B' : '1px solid var(--border-subtle)',
                              background: student.status === 'LATE' ? '#F59E0B' : 'var(--bg-input)',
                              color: student.status === 'LATE' ? '#FFFFFF' : '#FDE68A',
                              fontSize: '0.75rem',
                              fontWeight: 700,
                              cursor: isLocked ? 'not-allowed' : 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.3rem',
                              transition: 'all 0.1s ease',
                              opacity: isLocked && student.status !== 'LATE' ? 0.4 : 1,
                            }}
                          >
                            <Clock size={13} />
                            <span>Late</span>
                          </button>

                          {/* Excused Button */}
                          <button
                            type="button"
                            disabled={isLocked}
                            onClick={() => handleStatusClick(student, 'EXCUSED')}
                            style={{
                              padding: '0.35rem 0.65rem',
                              borderRadius: '6px',
                              border: student.status === 'EXCUSED' ? '1px solid #3B82F6' : '1px solid var(--border-subtle)',
                              background: student.status === 'EXCUSED' ? '#3B82F6' : 'var(--bg-input)',
                              color: student.status === 'EXCUSED' ? '#FFFFFF' : '#93C5FD',
                              fontSize: '0.75rem',
                              fontWeight: 700,
                              cursor: isLocked ? 'not-allowed' : 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.3rem',
                              transition: 'all 0.1s ease',
                              opacity: isLocked && student.status !== 'EXCUSED' ? 0.4 : 1,
                            }}
                          >
                            <FileText size={13} />
                            <span>Excused</span>
                          </button>

                          {/* Unmarked Indicator */}
                          {isUnmarked && (
                            <span
                              style={{
                                padding: '0.3rem 0.6rem',
                                borderRadius: '6px',
                                border: '1px dashed #EF4444',
                                background: 'rgba(239, 68, 68, 0.08)',
                                color: '#F87171',
                                fontSize: '0.72rem',
                                fontWeight: 700,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.25rem',
                              }}
                            >
                              <HelpCircle size={12} />
                              <span>UNMARKED</span>
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Excuse Details Column */}
                      <td style={{ padding: '0.85rem 1rem' }}>
                        {isExcused ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                            <span
                              style={{
                                fontSize: '0.75rem',
                                color: '#93C5FD',
                                background: 'rgba(59, 130, 246, 0.15)',
                                padding: '0.2rem 0.5rem',
                                borderRadius: '6px',
                                maxWidth: '220px',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                              title={student.excuseReason || 'Documented excuse'}
                            >
                              {student.excuseReason || 'Excused (No detail entered)'}
                            </span>
                            {!isLocked && (
                              <button
                                type="button"
                                onClick={() => setExcuseModalStudent(student)}
                                style={{
                                  background: 'transparent',
                                  border: 'none',
                                  color: 'var(--text-muted)',
                                  cursor: 'pointer',
                                  padding: '0.2rem',
                                }}
                                title="Edit excuse reason"
                              >
                                <Edit2 size={13} />
                              </button>
                            )}
                          </div>
                        ) : (
                          <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>—</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modals */}
      <AttendanceExcuseModal
        isOpen={excuseModalStudent !== null}
        studentName={excuseModalStudent ? `${excuseModalStudent.firstName} ${excuseModalStudent.lastName}` : ''}
        initialReason={excuseModalStudent?.excuseReason || ''}
        onClose={() => setExcuseModalStudent(null)}
        onSave={handleExcuseSaved}
      />

      <AttendanceReopenModal
        isOpen={isReopenModalOpen}
        registerDate={registerDate}
        classNameStr={classNameStr}
        onClose={() => setIsReopenModalOpen(false)}
        onConfirmReopen={onReopen}
      />

      <AttendanceAuditModal
        isOpen={isAuditModalOpen}
        registerDate={registerDate}
        classNameStr={classNameStr}
        logs={auditLogs}
        onClose={() => setIsAuditModalOpen(false)}
      />
    </div>
  );
}

