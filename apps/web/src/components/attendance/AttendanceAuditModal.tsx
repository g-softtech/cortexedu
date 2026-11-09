'use client';

import React from 'react';
import { X, History, User, Clock, ShieldCheck, CheckCircle2, Edit3, Lock, RefreshCw, FileText } from 'lucide-react';

export interface AuditLogEntry {
  id: string;
  action: 'REGISTER_CREATED' | 'RECORD_MARKED' | 'RECORD_UPDATED' | 'REGISTER_FINALIZED' | 'REGISTER_REOPENED';
  actorUserId: string;
  actorRole: string;
  metadata?: any;
  createdAt: string;
}

interface AttendanceAuditModalProps {
  isOpen: boolean;
  registerDate: string;
  classNameStr: string;
  logs: AuditLogEntry[];
  onClose: () => void;
}

export function AttendanceAuditModal({
  isOpen,
  registerDate,
  classNameStr,
  logs,
  onClose,
}: AttendanceAuditModalProps) {
  if (!isOpen) return null;

  const getActionBadge = (action: string) => {
    switch (action) {
      case 'REGISTER_CREATED':
        return {
          icon: <CheckCircle2 size={13} />,
          bg: 'rgba(59, 130, 246, 0.15)',
          color: '#93C5FD',
          label: 'Register Created',
        };
      case 'RECORD_MARKED':
        return {
          icon: <Edit3 size={13} />,
          bg: 'rgba(16, 185, 129, 0.15)',
          color: '#34D399',
          label: 'Record Marked',
        };
      case 'RECORD_UPDATED':
        return {
          icon: <Edit3 size={13} />,
          bg: 'rgba(245, 158, 11, 0.15)',
          color: '#FDE68A',
          label: 'Record Updated',
        };
      case 'REGISTER_FINALIZED':
        return {
          icon: <Lock size={13} />,
          bg: 'rgba(16, 185, 129, 0.25)',
          color: '#10B981',
          label: 'Register Finalized',
        };
      case 'REGISTER_REOPENED':
        return {
          icon: <RefreshCw size={13} />,
          bg: 'rgba(239, 68, 68, 0.2)',
          color: '#F87171',
          label: 'Register Reopened',
        };
      default:
        return {
          icon: <History size={13} />,
          bg: 'rgba(148, 163, 184, 0.15)',
          color: '#CBD5E1',
          label: action,
        };
    }
  };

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
          maxWidth: '680px',
          maxHeight: '85vh',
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
                background: 'rgba(217, 119, 6, 0.2)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#F59E0B',
              }}
            >
              <ShieldCheck size={20} />
            </div>
            <div>
              <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                Immutable Audit Trail
              </h3>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                {classNameStr} — {registerDate} ({logs.length} logged events)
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

        {/* Timeline Log List */}
        <div style={{ padding: '1.5rem', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {logs.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '2rem 1rem', color: 'var(--text-muted)' }}>
              <History size={32} style={{ margin: '0 auto 0.5rem auto', opacity: 0.5 }} />
              <p style={{ fontSize: '0.85rem' }}>No audit events recorded for this register yet.</p>
            </div>
          ) : (
            logs.map((log, idx) => {
              const badge = getActionBadge(log.action);
              const formattedDate = new Date(log.createdAt).toLocaleString(undefined, {
                year: 'numeric',
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              });

              return (
                <div
                  key={log.id || idx}
                  style={{
                    display: 'flex',
                    gap: '1rem',
                    paddingBottom: idx === logs.length - 1 ? 0 : '1rem',
                    borderBottom: idx === logs.length - 1 ? 'none' : '1px solid var(--border-subtle)',
                  }}
                >
                  <div
                    style={{
                      width: '28px',
                      height: '28px',
                      borderRadius: '50%',
                      background: badge.bg,
                      color: badge.color,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      marginTop: '2px',
                    }}
                  >
                    {badge.icon}
                  </div>

                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                      <span
                        style={{
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          padding: '0.2rem 0.5rem',
                          borderRadius: '12px',
                          background: badge.bg,
                          color: badge.color,
                        }}
                      >
                        {badge.label}
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', color: 'var(--text-muted)', fontSize: '0.75rem' }}>
                        <Clock size={12} />
                        <span>{formattedDate}</span>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                      <User size={13} style={{ opacity: 0.7 }} />
                      <span>Role: <strong>{log.actorRole}</strong></span>
                      {log.metadata?.reopenReason && (
                        <div style={{ marginTop: '0.2rem', padding: '0.4rem 0.6rem', borderRadius: '6px', background: 'var(--bg-input)', color: '#FDE68A', fontSize: '0.75rem', border: '1px solid rgba(245, 158, 11, 0.2)' }}>
                          <strong>Reopen Reason:</strong> {log.metadata.reopenReason}
                        </div>
                      )}
                      {log.metadata?.excuseReason && (
                        <div style={{ marginTop: '0.2rem', padding: '0.4rem 0.6rem', borderRadius: '6px', background: 'var(--bg-input)', color: '#93C5FD', fontSize: '0.75rem', border: '1px solid rgba(59, 130, 246, 0.2)' }}>
                          <strong>Excuse Reason:</strong> {log.metadata.excuseReason}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div style={{ padding: '1rem 1.5rem', borderTop: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'flex-end' }}>
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: '0.45rem 1rem',
              borderRadius: '8px',
              background: 'var(--bg-input)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-secondary)',
              fontSize: '0.85rem',
              cursor: 'pointer',
            }}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

