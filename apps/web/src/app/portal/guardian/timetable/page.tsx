'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { usePortal } from '@/context/portal-context';
import { apiFetch } from '@/lib/api-client';
import {
  Clock,
  Calendar,
  BookOpen,
  UserCheck,
  MapPin,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  CalendarCheck2,
  Sparkles,
  Info,
} from 'lucide-react';

interface TimetableEntry {
  id: string;
  dayOfWeek: number;
  startMinute: number;
  endMinute: number;
  subjectId: string | null;
  subjectName: string | null;
  subjectCode: string | null;
  staffProfileId: string | null;
  teacherName: string | null;
  venueId: string | null;
  venueName: string | null;
  periodSlotId: string | null;
  periodName: string | null;
  periodType: string | null;
}

interface TimetableResponse {
  wardId: string;
  studentName: string;
  studentNumber: string;
  classId: string | null;
  className: string | null;
  classArmId: string | null;
  classArmName: string | null;
  academicTermId: string | null;
  academicTermName: string | null;
  academicYearName: string | null;
  isPublished: boolean;
  schedule: {
    id: string;
    name: string;
    status: string;
    bellScheduleId?: string;
    publishedAt?: string;
  } | null;
  entries: TimetableEntry[];
  gridSummary: {
    totalAllocations: number;
    daysCount: number;
  };
}

const DAY_NAMES: Record<number, string> = {
  1: 'Monday',
  2: 'Tuesday',
  3: 'Wednesday',
  4: 'Thursday',
  5: 'Friday',
  6: 'Saturday',
  7: 'Sunday',
};

function formatMinute(minute: number): string {
  const hours = Math.floor(minute / 60);
  const mins = minute % 60;
  const period = hours >= 12 ? 'PM' : 'AM';
  const displayHours = hours % 12 === 0 ? 12 : hours % 12;
  const displayMins = mins.toString().padStart(2, '0');
  return `${displayHours}:${displayMins} ${period}`;
}

export default function GuardianTimetablePage() {
  const {
    activeContext,
    selectedWardId,
    selectedWard,
    setSelectedWardId,
  } = usePortal();

  const [timetableData, setTimetableData] = useState<TimetableResponse | null>(null);
  const [selectedDay, setSelectedDay] = useState<number | 'ALL'>('ALL');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const wards = activeContext?.guardianData?.wards || [];
  const currentWardId = selectedWardId || wards[0]?.wardId;

  const fetchTimetable = useCallback(async (wardId: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await apiFetch<TimetableResponse>(
        `api/v1/portal/guardian/wards/${wardId}/timetable`
      );
      if (res.success && res.data) {
        setTimetableData(res.data);
      } else {
        setError(res.message || 'Failed to retrieve published timetable');
      }
    } catch (err: any) {
      setError(err.message || 'Error connecting to timetable service');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (currentWardId) {
      fetchTimetable(currentWardId);
    }
  }, [currentWardId, fetchTimetable]);

  const entries = timetableData?.entries || [];

  // Group entries by day
  const entriesByDay = useMemo(() => {
    const map = new Map<number, TimetableEntry[]>();
    for (let day = 1; day <= 5; day++) {
      map.set(day, []);
    }
    for (const entry of entries) {
      const dayList = map.get(entry.dayOfWeek) || [];
      dayList.push(entry);
      map.set(entry.dayOfWeek, dayList);
    }
    // Sort entries in each day by startMinute
    map.forEach((list) => {
      list.sort((a, b) => a.startMinute - b.startMinute);
    });
    return map;
  }, [entries]);

  const displayedDays = useMemo(() => {
    if (selectedDay !== 'ALL') return [selectedDay];
    return [1, 2, 3, 4, 5];
  }, [selectedDay]);

  return (
    <div className="guardian-timetable-view" style={{ maxWidth: '1200px', margin: '0 auto' }}>
      {/* Page Header */}
      <div className="portal-page-header">
        <div className="portal-page-title-group">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
            <Link href="/portal/guardian" className="text-secondary" style={{ textDecoration: 'none', fontSize: '0.85rem' }}>
              &larr; Overview
            </Link>
          </div>
          <h1 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Clock size={24} className="text-gold" />
            Class Timetable & Schedule
          </h1>
          <p>
            Official weekly class schedule for {selectedWard?.firstName || timetableData?.studentName || 'Ward'} •{' '}
            {timetableData?.className
              ? `${timetableData.className}${timetableData.classArmName ? ` (${timetableData.classArmName})` : ''}`
              : 'Class Schedule'} • {timetableData?.academicTermName || 'Current Term'}
          </p>
        </div>

        {currentWardId && (
          <button
            onClick={() => fetchTimetable(currentWardId)}
            disabled={isLoading}
            className="btn-secondary"
            style={{ width: 'auto', padding: '0.5rem 1rem' }}
          >
            <RefreshCw size={15} className={isLoading ? 'animate-spin' : ''} />
            <span>Refresh</span>
          </button>
        )}
      </div>

      {/* Ward Switcher Pills */}
      {wards.length > 1 && (
        <div className="ward-pills-bar" style={{ marginBottom: '1.5rem' }}>
          {wards.map((w) => {
            const isSelected = w.wardId === currentWardId;
            return (
              <button
                key={w.wardId}
                id={`timetable-ward-pill-${w.wardId}`}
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

      {/* Schedule Meta Status Bar */}
      <div
        className="glass-panel"
        style={{
          padding: '1rem 1.25rem',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '1rem',
          marginBottom: '1.5rem',
          borderRadius: '10px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Calendar size={18} className="text-gold" />
            <span style={{ fontWeight: 600, fontSize: '0.95rem' }}>
              {timetableData?.schedule?.name || 'Academic Class Schedule'}
            </span>
          </div>

          {timetableData?.isPublished ? (
            <span
              className="badge"
              style={{
                background: 'rgba(16, 185, 129, 0.15)',
                color: '#10b981',
                border: '1px solid rgba(16, 185, 129, 0.3)',
                padding: '0.25rem 0.65rem',
                borderRadius: '999px',
                fontSize: '0.75rem',
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
              }}
            >
              <CheckCircle2 size={12} />
              PUBLISHED
            </span>
          ) : (
            <span
              className="badge"
              style={{
                background: 'rgba(239, 68, 68, 0.15)',
                color: '#ef4444',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                padding: '0.25rem 0.65rem',
                borderRadius: '999px',
                fontSize: '0.75rem',
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
              }}
            >
              <AlertCircle size={12} />
              NOT PUBLISHED
            </span>
          )}

          {timetableData?.academicTermName && (
            <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
              {timetableData.academicTermName} ({timetableData.academicYearName || ''})
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
          <span>Allocated Periods: <strong style={{ color: 'var(--text-primary)' }}>{timetableData?.gridSummary?.totalAllocations ?? 0}</strong></span>
          <span>•</span>
          <span>Active Days: <strong style={{ color: 'var(--text-primary)' }}>{timetableData?.gridSummary?.daysCount ?? 0}</strong></span>
        </div>
      </div>

      {/* Day Filter Pills */}
      <div
        style={{
          display: 'flex',
          gap: '0.5rem',
          overflowX: 'auto',
          paddingBottom: '0.5rem',
          marginBottom: '1.5rem',
        }}
      >
        <button
          onClick={() => setSelectedDay('ALL')}
          className={`btn-filter ${selectedDay === 'ALL' ? 'active' : ''}`}
          style={{
            padding: '0.4rem 0.85rem',
            borderRadius: '6px',
            fontSize: '0.85rem',
            fontWeight: 500,
            cursor: 'pointer',
            border: selectedDay === 'ALL' ? '1px solid var(--accent-gold)' : '1px solid rgba(255, 255, 255, 0.1)',
            background: selectedDay === 'ALL' ? 'rgba(217, 119, 6, 0.2)' : 'rgba(255, 255, 255, 0.03)',
            color: selectedDay === 'ALL' ? '#f59e0b' : 'var(--text-secondary)',
          }}
        >
          All Days (Mon - Fri)
        </button>
        {[1, 2, 3, 4, 5].map((day) => {
          const isCurrent = selectedDay === day;
          return (
            <button
              key={day}
              onClick={() => setSelectedDay(day)}
              className={`btn-filter ${isCurrent ? 'active' : ''}`}
              style={{
                padding: '0.4rem 0.85rem',
                borderRadius: '6px',
                fontSize: '0.85rem',
                fontWeight: 500,
                cursor: 'pointer',
                border: isCurrent ? '1px solid var(--accent-gold)' : '1px solid rgba(255, 255, 255, 0.1)',
                background: isCurrent ? 'rgba(217, 119, 6, 0.2)' : 'rgba(255, 255, 255, 0.03)',
                color: isCurrent ? '#f59e0b' : 'var(--text-secondary)',
              }}
            >
              {DAY_NAMES[day]}
            </button>
          );
        })}
      </div>

      {/* Main Timetable Content */}
      {isLoading ? (
        <div className="glass-panel" style={{ padding: '3rem', textAlign: 'center' }}>
          <RefreshCw size={28} className="animate-spin text-gold" style={{ margin: '0 auto 1rem' }} />
          <p style={{ color: 'var(--text-secondary)' }}>Loading published timetable schedule...</p>
        </div>
      ) : error ? (
        <div className="glass-panel" style={{ padding: '2rem', textAlign: 'center', borderColor: 'rgba(239, 68, 68, 0.3)' }}>
          <AlertCircle size={32} className="text-rose" style={{ margin: '0 auto 0.75rem' }} />
          <h3 style={{ fontSize: '1.1rem', marginBottom: '0.5rem' }}>Failed to Load Timetable</h3>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>{error}</p>
        </div>
      ) : !timetableData?.isPublished || entries.length === 0 ? (
        <div className="glass-panel" style={{ padding: '3.5rem 2rem', textAlign: 'center' }}>
          <Clock size={40} className="text-secondary" style={{ margin: '0 auto 1rem', opacity: 0.6 }} />
          <h3 style={{ fontSize: '1.2rem', marginBottom: '0.5rem' }}>No Published Timetable Available</h3>
          <p style={{ color: 'var(--text-secondary)', maxWidth: '500px', margin: '0 auto 1.5rem', fontSize: '0.9rem' }}>
            The school administration has not yet published an active timetable schedule for{' '}
            {timetableData?.className || 'this class'} in the selected academic term. Please check back later.
          </p>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', background: 'rgba(255, 255, 255, 0.03)', padding: '0.5rem 1rem', borderRadius: '6px', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
            <Info size={14} />
            Timetables are updated and published by the school administrative office.
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
          {displayedDays.map((day) => {
            const dayEntries = entriesByDay.get(day) || [];
            return (
              <div key={day} className="glass-panel" style={{ padding: '1.5rem', borderRadius: '12px' }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
                    paddingBottom: '0.75rem',
                    marginBottom: '1rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <CalendarCheck2 size={18} className="text-gold" />
                    <h3 style={{ fontSize: '1.1rem', margin: 0 }}>{DAY_NAMES[day]}</h3>
                  </div>
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    {dayEntries.length} {dayEntries.length === 1 ? 'Period' : 'Periods'}
                  </span>
                </div>

                {dayEntries.length === 0 ? (
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', fontStyle: 'italic', margin: '1rem 0' }}>
                    No scheduled periods for {DAY_NAMES[day]}.
                  </p>
                ) : (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
                      gap: '1rem',
                    }}
                  >
                    {dayEntries.map((entry) => {
                      const isBreak =
                        entry.periodType === 'BREAK' ||
                        (entry.subjectName && entry.subjectName.toLowerCase().includes('break'));

                      return (
                        <div
                          key={entry.id}
                          style={{
                            background: isBreak
                              ? 'rgba(255, 255, 255, 0.02)'
                              : 'rgba(255, 255, 255, 0.04)',
                            border: isBreak
                              ? '1px dashed rgba(255, 255, 255, 0.15)'
                              : '1px solid rgba(255, 255, 255, 0.08)',
                            borderRadius: '8px',
                            padding: '1rem',
                            display: 'flex',
                            flexDirection: 'column',
                            justifyContent: 'space-between',
                            transition: 'border-color 0.2s',
                          }}
                        >
                          <div>
                            {/* Period Header */}
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                marginBottom: '0.5rem',
                              }}
                            >
                              <span
                                style={{
                                  fontSize: '0.75rem',
                                  fontWeight: 600,
                                  textTransform: 'uppercase',
                                  letterSpacing: '0.05em',
                                  color: isBreak ? 'var(--text-secondary)' : '#f59e0b',
                                }}
                              >
                                {entry.periodName || 'Period'}
                              </span>

                              <span
                                style={{
                                  fontSize: '0.75rem',
                                  color: 'var(--text-secondary)',
                                  background: 'rgba(255, 255, 255, 0.05)',
                                  padding: '0.15rem 0.4rem',
                                  borderRadius: '4px',
                                }}
                              >
                                {formatMinute(entry.startMinute)} – {formatMinute(entry.endMinute)}
                              </span>
                            </div>

                            {/* Subject Title */}
                            <h4
                              style={{
                                fontSize: '1rem',
                                fontWeight: 600,
                                margin: '0 0 0.5rem 0',
                                color: isBreak ? 'var(--text-secondary)' : 'var(--text-primary)',
                              }}
                            >
                              {entry.subjectName || (isBreak ? 'Break / Recess' : 'Unassigned Subject')}
                            </h4>

                            {entry.subjectCode && (
                              <span
                                style={{
                                  fontSize: '0.7rem',
                                  background: 'rgba(245, 158, 11, 0.1)',
                                  color: '#f59e0b',
                                  padding: '0.1rem 0.35rem',
                                  borderRadius: '3px',
                                  fontWeight: 500,
                                }}
                              >
                                {entry.subjectCode}
                              </span>
                            )}
                          </div>

                          {/* Teacher and Venue Footer */}
                          {!isBreak && (
                            <div
                              style={{
                                marginTop: '1rem',
                                paddingTop: '0.75rem',
                                borderTop: '1px solid rgba(255, 255, 255, 0.05)',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '0.35rem',
                                fontSize: '0.8rem',
                                color: 'var(--text-secondary)',
                              }}
                            >
                              {entry.teacherName && (
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                                  <UserCheck size={14} className="text-teal" />
                                  <span>{entry.teacherName}</span>
                                </div>
                              )}
                              {entry.venueName && (
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                                  <MapPin size={14} className="text-emerald" />
                                  <span>{entry.venueName}</span>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
