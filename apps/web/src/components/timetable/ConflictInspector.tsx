'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  AlertTriangle,
  AlertOctagon,
  CheckCircle2,
  Clock,
  User,
  MapPin,
  BookOpen,
  ArrowRight,
  RefreshCw,
  Info,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  TimetableScheduleItem,
  ConflictAnalysisResult,
  ConflictItem,
} from './timetable-types';
import { timetableApi } from './timetable-api';

interface ConflictInspectorProps {
  schoolId: string;
  selectedSchedule: TimetableScheduleItem | null;
  onNavigateToGrid: (classId?: string) => void;
}

export function ConflictInspector({
  schoolId,
  selectedSchedule,
  onNavigateToGrid,
}: ConflictInspectorProps) {
  const [analysis, setAnalysis] = useState<ConflictAnalysisResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runAnalysis = useCallback(async () => {
    if (!selectedSchedule) {
      setAnalysis(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const result = await timetableApi.analyzeConflicts(schoolId, selectedSchedule.id);
      setAnalysis(result);
    } catch (err: any) {
      setError(err.message || 'Conflict analysis scan failed.');
    } finally {
      setLoading(false);
    }
  }, [schoolId, selectedSchedule]);

  useEffect(() => {
    runAnalysis();
  }, [runAnalysis]);

  if (!selectedSchedule) {
    return (
      <div className="glass-panel" style={{ padding: '3rem 1rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
        <Clock size={36} color="var(--gold-glow)" style={{ margin: '0 auto 1rem' }} />
        <h3 style={{ fontSize: '1.1rem', fontWeight: 700 }}>Select a Timetable Schedule</h3>
        <p style={{ fontSize: '0.85rem', marginTop: '0.25rem' }}>
          Choose a schedule to audit for teacher double-booking, venue collisions, cohort overlaps, and workload constraints.
        </p>
      </div>
    );
  }

  const hardConflicts = analysis?.hardConflicts || [];
  const softConflicts = analysis?.softConflicts || [];
  const hasHard = hardConflicts.length > 0;
  const hasSoft = softConflicts.length > 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Header & Scan Status */}
      <div
        className="glass-panel"
        style={{
          padding: '1.25rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <h2 style={{ fontSize: '1.2rem', fontWeight: 800 }}>Conflict & Constraint Inspector</h2>
            <span
              style={{
                fontSize: '0.7rem',
                fontWeight: 800,
                padding: '2px 8px',
                borderRadius: '12px',
                background: 'rgba(245, 158, 11, 0.2)',
                color: '#FDE68A',
                border: '1px solid rgba(245, 158, 11, 0.4)',
              }}
            >
              Auditing: {selectedSchedule.name}
            </span>
          </div>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.82rem', marginTop: '2px' }}>
            Authoritative preflight audit for schedule publication. Zero hard conflicts are required to publish.
          </p>
        </div>

        <button
          onClick={runAnalysis}
          disabled={loading}
          className="btn-secondary"
          style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.55rem 1rem' }}
        >
          <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          <span>{loading ? 'Scanning...' : 'Rescan Schedule'}</span>
        </button>
      </div>

      {error && (
        <div
          style={{
            padding: '0.75rem 1rem',
            borderRadius: '10px',
            background: 'rgba(239, 68, 68, 0.15)',
            border: '1px solid #EF4444',
            color: '#FCA5A5',
            fontSize: '0.85rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <AlertTriangle size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* Summary Scorecard */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
        {/* Publication Status Card */}
        <div
          data-testid="publication-readiness"
          className="glass-panel"
          style={{
            padding: '1.25rem',
            border: hasHard ? '1px solid #EF4444' : '1px solid #039771',
            background: hasHard ? 'rgba(239, 68, 68, 0.08)' : 'rgba(3, 151, 113, 0.08)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {hasHard ? <ShieldAlert size={20} color="#EF4444" /> : <ShieldCheck size={20} color="#039771" />}
            <span style={{ fontSize: '0.8rem', fontWeight: 800, color: hasHard ? '#FCA5A5' : '#A7F3D0' }}>
              PUBLICATION READINESS
            </span>
          </div>
          <div style={{ fontSize: '1.3rem', fontWeight: 800, marginTop: '0.5rem' }}>
            {hasHard ? 'BLOCKED' : 'READY TO PUBLISH'}
          </div>
          <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
            {hasHard
              ? `${hardConflicts.length} blocking collisions prevent schedule publication.`
              : 'Zero hard conflicts detected. Schedule satisfies all mutual exclusion constraints.'}
          </p>
        </div>

        {/* Hard Conflicts Count Card */}
        <div
          className="glass-panel"
          style={{
            padding: '1.25rem',
            border: '1px solid rgba(239, 68, 68, 0.3)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <AlertOctagon size={18} color="#EF4444" />
            <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#FCA5A5' }}>
              HARD BLOCKING CONFLICTS
            </span>
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#EF4444', marginTop: '0.35rem' }}>
            {hardConflicts.length}
          </div>
          <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            Teacher double-booking, venue collisions, cohort overlaps, break slots
          </p>
        </div>

        {/* Soft Warnings Count Card */}
        <div
          className="glass-panel"
          style={{
            padding: '1.25rem',
            border: '1px solid rgba(245, 158, 11, 0.3)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <AlertTriangle size={18} color="#F59E0B" />
            <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#FDE68A' }}>
              SOFT ADVISORY WARNINGS
            </span>
          </div>
          <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#F59E0B', marginTop: '0.35rem' }}>
            {softConflicts.length}
          </div>
          <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
            Curriculum period count deviations, unassigned staff, unassigned venues
          </p>
        </div>
      </div>

      {/* HARD CONFLICTS SECTION */}
      {hasHard && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <AlertOctagon size={18} color="#EF4444" />
            <h3 style={{ fontSize: '1rem', fontWeight: 800, color: '#FCA5A5' }}>
              Blocking Hard Conflicts ({hardConflicts.length})
            </h3>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {hardConflicts.map((c, i) => (
              <div
                key={`hard-${i}`}
                className="glass-panel"
                style={{
                  padding: '1rem',
                  borderLeft: '4px solid #EF4444',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.75rem',
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <span
                      style={{
                        fontSize: '0.7rem',
                        fontWeight: 800,
                        padding: '1px 6px',
                        borderRadius: '4px',
                        background: 'rgba(239, 68, 68, 0.2)',
                        color: '#FCA5A5',
                        border: '1px solid rgba(239, 68, 68, 0.4)',
                      }}
                    >
                      {c.type}
                    </span>
                    <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#F8FAFC' }}>
                      {c.message}
                    </span>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '1rem',
                      marginTop: '0.35rem',
                      fontSize: '0.75rem',
                      color: 'var(--text-secondary)',
                      flexWrap: 'wrap',
                    }}
                  >
                    {c.dayOfWeek && (
                      <span style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
                        <Clock size={12} color="var(--gold-glow)" /> {c.dayOfWeek} {c.timeWindow ? `(${c.timeWindow})` : ''}
                      </span>
                    )}
                    {c.className && (
                      <span>Class: <strong>{c.className}</strong></span>
                    )}
                    {c.teacherName && (
                      <span style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
                        <User size={12} /> {c.teacherName}
                      </span>
                    )}
                    {c.venueName && (
                      <span style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
                        <MapPin size={12} /> {c.venueName}
                      </span>
                    )}
                  </div>
                </div>

                <button
                  onClick={() => onNavigateToGrid(c.classId)}
                  className="btn-secondary"
                  style={{
                    padding: '0.4rem 0.75rem',
                    fontSize: '0.75rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.3rem',
                  }}
                >
                  <span>Resolve in Grid</span>
                  <ArrowRight size={13} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SOFT CONFLICTS SECTION */}
      {hasSoft && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginTop: '0.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <AlertTriangle size={18} color="#F59E0B" />
            <h3 style={{ fontSize: '1rem', fontWeight: 800, color: '#FDE68A' }}>
              Advisory Soft Warnings ({softConflicts.length})
            </h3>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {softConflicts.map((c, i) => (
              <div
                key={`soft-${i}`}
                className="glass-panel"
                style={{
                  padding: '1rem',
                  borderLeft: '4px solid #F59E0B',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.75rem',
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <span
                      style={{
                        fontSize: '0.7rem',
                        fontWeight: 800,
                        padding: '1px 6px',
                        borderRadius: '4px',
                        background: 'rgba(245, 158, 11, 0.2)',
                        color: '#FDE68A',
                        border: '1px solid rgba(245, 158, 11, 0.4)',
                      }}
                    >
                      {c.type}
                    </span>
                    <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#F8FAFC' }}>
                      {c.message}
                    </span>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '1rem',
                      marginTop: '0.35rem',
                      fontSize: '0.75rem',
                      color: 'var(--text-secondary)',
                      flexWrap: 'wrap',
                    }}
                  >
                    {c.className && <span>Class: <strong>{c.className}</strong></span>}
                    {c.subjectName && <span>Subject: <strong>{c.subjectName}</strong></span>}
                    {c.details && c.details.required && (
                      <span>
                        Target: {c.details.required} periods / Scheduled: {c.details.scheduled}
                      </span>
                    )}
                  </div>
                </div>

                <button
                  onClick={() => onNavigateToGrid(c.classId)}
                  className="btn-secondary"
                  style={{
                    padding: '0.4rem 0.75rem',
                    fontSize: '0.75rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.3rem',
                  }}
                >
                  <span>Review Grid</span>
                  <ArrowRight size={13} />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Clean Bill of Health */}
      {!hasHard && !hasSoft && (
        <div
          className="glass-panel"
          style={{
            padding: '3rem 1rem',
            textAlign: 'center',
            color: '#A7F3D0',
            border: '1px solid #10B981',
            background: 'rgba(16, 185, 129, 0.08)',
          }}
        >
          <CheckCircle2 size={42} color="#10B981" style={{ margin: '0 auto 1rem' }} />
          <h3 style={{ fontSize: '1.2rem', fontWeight: 800 }}>Clean Bill of Health!</h3>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
            Zero hard collisions and zero advisory warnings found in "{selectedSchedule.name}".
            This schedule is ready for publication.
          </p>
        </div>
      )}
    </div>
  );
}
