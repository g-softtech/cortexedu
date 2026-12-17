'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Printer,
  Calendar,
  Clock,
  User,
  MapPin,
  BookOpen,
  Layers,
  Building,
  RefreshCw,
  AlertTriangle,
  Users,
} from 'lucide-react';
import {
  PublishedTimetableViewResult,
  ClassroomVenueItem,
  DayOfWeek,
  PeriodSlotType,
  DAYS_OF_WEEK,
} from './timetable-types';
import { timetableApi } from './timetable-api';

interface PublishedTimetableViewProps {
  schoolId: string;
  academicTermId: string;
  classes: Array<{ id: string; name: string; code?: string; arms?: Array<{ id: string; name: string }> }>;
  staffMembers: Array<{ id: string; firstName: string; lastName: string; staffNumber?: string }>;
  venues: ClassroomVenueItem[];
}

type ViewMode = 'CLASS' | 'TEACHER' | 'VENUE';

export function PublishedTimetableView({
  schoolId,
  academicTermId,
  classes,
  staffMembers,
  venues,
}: PublishedTimetableViewProps) {
  const [viewMode, setViewMode] = useState<ViewMode>('CLASS');

  // Selected entities for each view mode
  const [selectedClassId, setSelectedClassId] = useState<string>(classes[0]?.id || '');
  const [selectedArmId, setSelectedArmId] = useState<string>('');
  const [selectedStaffId, setSelectedStaffId] = useState<string>(staffMembers[0]?.id || '');
  const [selectedVenueId, setSelectedVenueId] = useState<string>(venues[0]?.id || '');

  useEffect(() => {
    if (!selectedClassId && classes.length > 0) setSelectedClassId(classes[0].id);
    if (!selectedStaffId && staffMembers.length > 0) setSelectedStaffId(staffMembers[0].id);
    if (!selectedVenueId && venues.length > 0) setSelectedVenueId(venues[0].id);
  }, [classes, staffMembers, venues, selectedClassId, selectedStaffId, selectedVenueId]);

  const [viewData, setViewData] = useState<PublishedTimetableViewResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId),
    [classes, selectedClassId]
  );
  const availableArms = useMemo(() => selectedClass?.arms || [], [selectedClass]);

  // Load published view based on current mode
  const loadView = useCallback(async () => {
    if (!schoolId || !academicTermId) return;

    setLoading(true);
    setError(null);

    try {
      if (viewMode === 'CLASS') {
        if (!selectedClassId) return;
        const res = await timetableApi.getClassView(
          schoolId,
          selectedClassId,
          academicTermId,
          selectedArmId || undefined
        );
        setViewData(res);
      } else if (viewMode === 'TEACHER') {
        if (!selectedStaffId) return;
        const res = await timetableApi.getTeacherView(schoolId, selectedStaffId, academicTermId);
        setViewData(res);
      } else if (viewMode === 'VENUE') {
        if (!selectedVenueId) return;
        const res = await timetableApi.getVenueView(schoolId, selectedVenueId, academicTermId);
        setViewData(res);
      }
    } catch (err: any) {
      setError(
        err.message || 'No published timetable found for the current term and selected target.'
      );
      setViewData(null);
    } finally {
      setLoading(false);
    }
  }, [
    schoolId,
    academicTermId,
    viewMode,
    selectedClassId,
    selectedArmId,
    selectedStaffId,
    selectedVenueId,
  ]);

  useEffect(() => {
    loadView();
  }, [loadView]);

  // Generate grid mapping: slot key -> entry
  // Collect all unique period slots present in entries
  const slotsMap = useMemo(() => {
    const map = new Map<
      string,
      { id: string; name: string; order: number; start: string; end: string; activityName: string | null }
    >();
    if (!viewData) return [];
    for (const e of viewData.entries) {
      if (e.periodSlot) {
        map.set(e.periodSlot.id, {
          id: e.periodSlot.id,
          name: e.periodSlot.name,
          order: e.periodSlot.periodOrder,
          start: e.startTime,
          end: e.endTime,
          activityName: e.periodSlot.activityType?.name || null,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.order - b.order);
  }, [viewData]);

  const entryLookup = useMemo(() => {
    const map = new Map<string, any>();
    if (!viewData) return map;
    for (const e of viewData.entries) {
      map.set(`${e.dayOfWeek}:${e.periodSlotId}`, e);
    }
    return map;
  }, [viewData]);

  const displayDays: DayOfWeek[] = useMemo(
    () => ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'],
    []
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Top Filter and Mode Switcher */}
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
        {/* Mode Switcher Tabs */}
        <div style={{ display: 'flex', gap: '0.4rem', background: 'var(--bg-input)', padding: '0.3rem', borderRadius: '10px' }}>
          <button
            data-testid="view-mode-class"
            onClick={() => setViewMode('CLASS')}
            style={{
              padding: '0.45rem 0.95rem',
              borderRadius: '8px',
              border: 'none',
              background: viewMode === 'CLASS' ? 'var(--gold-glow)' : 'transparent',
              color: viewMode === 'CLASS' ? '#000' : 'var(--text-secondary)',
              fontWeight: 800,
              fontSize: '0.8rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
            }}
          >
            <Layers size={14} /> Class Timetable
          </button>

          <button
            data-testid="view-mode-teacher"
            onClick={() => setViewMode('TEACHER')}
            style={{
              padding: '0.45rem 0.95rem',
              borderRadius: '8px',
              border: 'none',
              background: viewMode === 'TEACHER' ? 'var(--gold-glow)' : 'transparent',
              color: viewMode === 'TEACHER' ? '#000' : 'var(--text-secondary)',
              fontWeight: 800,
              fontSize: '0.8rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
            }}
          >
            <User size={14} /> Teacher Timetable
          </button>

          <button
            data-testid="view-mode-venue"
            onClick={() => setViewMode('VENUE')}
            style={{
              padding: '0.45rem 0.95rem',
              borderRadius: '8px',
              border: 'none',
              background: viewMode === 'VENUE' ? 'var(--gold-glow)' : 'transparent',
              color: viewMode === 'VENUE' ? '#000' : 'var(--text-secondary)',
              fontWeight: 800,
              fontSize: '0.8rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
            }}
          >
            <MapPin size={14} /> Venue Occupancy
          </button>
        </div>

        {/* Target Entity Selectors */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          {viewMode === 'CLASS' && (
            <>
              <select
                value={selectedClassId}
                onChange={(e) => {
                  setSelectedClassId(e.target.value);
                  setSelectedArmId('');
                }}
                style={{
                  padding: '0.45rem 0.75rem',
                  background: 'var(--bg-input)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: '8px',
                  color: 'var(--text-primary)',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                }}
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id} style={{ background: '#0A192E', color: '#F8FAFC' }}>
                    {c.name} {c.code ? `(${c.code})` : ''}
                  </option>
                ))}
              </select>

              {availableArms.length > 0 && (
                <select
                  value={selectedArmId}
                  onChange={(e) => setSelectedArmId(e.target.value)}
                  style={{
                    padding: '0.45rem 0.75rem',
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '8px',
                    color: 'var(--text-primary)',
                    fontSize: '0.85rem',
                  }}
                >
                  <option value="" style={{ background: '#0A192E', color: '#F8FAFC' }}>
                    Class-Wide (All Arms)
                  </option>
                  {availableArms.map((a) => (
                    <option key={a.id} value={a.id} style={{ background: '#0A192E', color: '#F8FAFC' }}>
                      {a.name}
                    </option>
                  ))}
                </select>
              )}
            </>
          )}

          {viewMode === 'TEACHER' && (
            <select
              value={selectedStaffId}
              onChange={(e) => setSelectedStaffId(e.target.value)}
              style={{
                padding: '0.45rem 0.75rem',
                background: 'var(--bg-input)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '8px',
                color: 'var(--text-primary)',
                fontSize: '0.85rem',
                fontWeight: 600,
              }}
            >
              {staffMembers.map((s) => (
                <option key={s.id} value={s.id} style={{ background: '#0A192E', color: '#F8FAFC' }}>
                  {s.firstName} {s.lastName} {s.staffNumber ? `(${s.staffNumber})` : ''}
                </option>
              ))}
            </select>
          )}

          {viewMode === 'VENUE' && (
            <select
              value={selectedVenueId}
              onChange={(e) => setSelectedVenueId(e.target.value)}
              style={{
                padding: '0.45rem 0.75rem',
                background: 'var(--bg-input)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '8px',
                color: 'var(--text-primary)',
                fontSize: '0.85rem',
                fontWeight: 600,
              }}
            >
              {venues.map((v) => (
                <option key={v.id} value={v.id} style={{ background: '#0A192E', color: '#F8FAFC' }}>
                  {v.name} ({v.type})
                </option>
              ))}
            </select>
          )}

          <button
            data-testid="print-timetable-btn"
            onClick={() => window.print()}
            className="btn-secondary"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.45rem 0.85rem',
              fontSize: '0.8rem',
            }}
            title="Print or export PDF"
          >
            <Printer size={15} />
            <span>Print Grid</span>
          </button>
        </div>
      </div>

      {/* Error / Empty State */}
      {error && (
        <div
          className="glass-panel"
          style={{
            padding: '2.5rem',
            textAlign: 'center',
            color: '#FCA5A5',
            border: '1px solid #EF4444',
            background: 'rgba(239, 68, 68, 0.08)',
          }}
        >
          <AlertTriangle size={36} color="#EF4444" style={{ margin: '0 auto 0.75rem' }} />
          <h3 style={{ fontSize: '1.1rem', fontWeight: 800 }}>No Published Timetable Found</h3>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
            {error}
          </p>
        </div>
      )}

      {/* Timetable Grid View */}
      {viewData && (
        <div className="glass-panel" style={{ padding: '1.5rem', borderRadius: '16px' }}>
          {/* Header Banner */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              borderBottom: '2px solid var(--border-card)',
              paddingBottom: '1rem',
              marginBottom: '1rem',
              flexWrap: 'wrap',
              gap: '1rem',
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <h3 style={{ fontSize: '1.3rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                  {viewMode === 'CLASS'
                    ? `${viewData.className || 'Class'} Timetable`
                    : viewMode === 'TEACHER'
                    ? `${viewData.teacherName || 'Teacher'} Teaching Schedule`
                    : `${viewData.venueName || 'Venue'} Occupancy Schedule`}
                </h3>
                <span
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: 800,
                    padding: '2px 8px',
                    borderRadius: '10px',
                    background: 'rgba(3, 151, 113, 0.2)',
                    color: '#6EE7B7',
                    border: '1px solid #039771',
                  }}
                >
                  OFFICIAL PUBLISHED
                </span>
              </div>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                Master Schedule: <strong>{viewData.schedule?.name}</strong>
              </p>
            </div>

            {/* Metrics */}
            <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--gold-glow)' }}>
                  {viewData.gridSummary?.totalPeriods || viewData.entries.length}
                </div>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Total Periods / Week</div>
              </div>

              {viewData.weeklyWorkloadPeriods !== undefined && (
                <div style={{ textAlign: 'right', borderLeft: '1px solid var(--border-subtle)', paddingLeft: '1rem' }}>
                  <div style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--teal-accent)' }}>
                    {viewData.weeklyWorkloadPeriods}
                  </div>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Assigned Teaching Periods</div>
                </div>
              )}
            </div>
          </div>

          {/* Grid Table */}
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '850px' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                  <th style={{ width: '130px', padding: '0.75rem 0.5rem', textAlign: 'left', color: 'var(--text-secondary)', fontSize: '0.75rem' }}>
                    PERIOD / TIME
                  </th>
                  {displayDays.map((day) => (
                    <th
                      key={day}
                      style={{
                        padding: '0.75rem 0.5rem',
                        textAlign: 'center',
                        color: 'var(--gold-light)',
                        fontSize: '0.82rem',
                        fontWeight: 700,
                      }}
                    >
                      {day}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {slotsMap.map((slot) => (
                  <tr key={slot.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                    <td style={{ padding: '0.75rem 0.5rem', borderRight: '1px solid var(--border-subtle)' }}>
                      <div style={{ fontWeight: 800, fontSize: '0.85rem' }}>{slot.name}</div>
                      {slot.activityName && (
                        <div style={{ fontSize: '0.68rem', color: '#5EEAD4', fontWeight: 700, marginTop: '2px' }}>
                          {slot.activityName}
                        </div>
                      )}
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                        {slot.start} - {slot.end}
                      </div>
                    </td>

                    {displayDays.map((day) => {
                      const entry = entryLookup.get(`${day}:${slot.id}`);
                      return (
                        <td
                          key={day}
                          style={{
                            padding: '0.5rem',
                            verticalAlign: 'top',
                            borderRight: '1px solid var(--border-subtle)',
                            width: '18%',
                          }}
                        >
                          {entry ? (
                            <div
                              style={{
                                background: 'rgba(30, 41, 59, 0.75)',
                                border: '1px solid rgba(20, 184, 166, 0.3)',
                                borderRadius: '8px',
                                padding: '0.5rem',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '0.25rem',
                              }}
                            >
                              <div style={{ fontWeight: 800, fontSize: '0.82rem', color: '#F8FAFC' }}>
                                {entry.subject?.name || 'Lesson'}
                              </div>

                              {viewMode !== 'CLASS' && entry.class && (
                                <div style={{ fontSize: '0.72rem', color: 'var(--gold-glow)' }}>
                                  Class: <strong>{entry.class.name}</strong> {entry.classArm ? `(${entry.classArm.name})` : ''}
                                </div>
                              )}

                              {viewMode !== 'TEACHER' && (
                                <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '3px' }}>
                                  <User size={11} />
                                  <span>{entry.teacher ? `${entry.teacher.firstName} ${entry.teacher.lastName}` : 'TBA'}</span>
                                </div>
                              )}

                              {viewMode !== 'VENUE' && (
                                <div style={{ fontSize: '0.7rem', color: '#94A3B8', display: 'flex', alignItems: 'center', gap: '3px' }}>
                                  <MapPin size={11} color="#039771" />
                                  <span>{entry.venue?.name || 'TBA'}</span>
                                </div>
                              )}
                            </div>
                          ) : (
                            <div style={{ height: '50px' }} />
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
