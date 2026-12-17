'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { usePortal } from '@/context/portal-context';
import { apiFetch } from '@/lib/api-client';
import {
  Clock,
  Calendar,
  BookOpen,
  MapPin,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Users,
} from 'lucide-react';

interface TeacherTimetableEntry {
  id: string;
  dayOfWeek: number;
  startMinute: number;
  endMinute: number;
  classId: string | null;
  className: string | null;
  classArmId: string | null;
  classArmName: string | null;
  subjectId: string | null;
  subjectName: string | null;
  subjectCode: string | null;
  venueId: string | null;
  venueName: string | null;
  periodSlotId: string | null;
  periodName: string | null;
  periodType: string | null;
  activityName: string | null;
}

interface TeacherTimetableResponse {
  staffProfileId: string;
  staffName: string;
  staffNumber: string;
  schoolId: string;
  schoolName: string;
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
  entries: TeacherTimetableEntry[];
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
  return `${displayHours}:${mins.toString().padStart(2, '0')} ${period}`;
}

export default function TeacherTimetablePage() {
  const { activeContext } = usePortal();
  const activeSchoolId = activeContext?.activeSchool?.id;

  const [timetableData, setTimetableData] = useState<TeacherTimetableResponse | null>(null);
  const [selectedDay, setSelectedDay] = useState<number | 'ALL'>('ALL');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchTimetable = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const url = activeSchoolId
        ? `api/v1/portal/teacher/timetable?schoolId=${activeSchoolId}`
        : 'api/v1/portal/teacher/timetable';
      const res = await apiFetch<TeacherTimetableResponse>(url);
      if (res.success && res.data) {
        setTimetableData(res.data);
      } else {
        setError(res.message || 'Failed to retrieve your teaching schedule');
      }
    } catch (err: any) {
      setError(err.message || 'Error connecting to timetable service');
    } finally {
      setIsLoading(false);
    }
  }, [activeSchoolId]);

  useEffect(() => {
    fetchTimetable();
  }, [fetchTimetable]);

  const entries = timetableData?.entries || [];

  const entriesByDay = useMemo(() => {
    const map = new Map<number, TeacherTimetableEntry[]>();
    for (let day = 1; day <= 5; day++) {
      map.set(day, []);
    }
    for (const entry of entries) {
      const list = map.get(entry.dayOfWeek) || [];
      list.push(entry);
      map.set(entry.dayOfWeek, list);
    }
    map.forEach((list) => list.sort((a, b) => a.startMinute - b.startMinute));
    return map;
  }, [entries]);

  const displayedDays = useMemo(() => {
    if (selectedDay !== 'ALL') return [selectedDay];
    return [1, 2, 3, 4, 5];
  }, [selectedDay]);

  return (
    <div style={{ maxWidth: '1200px', margin: '0 auto' }}>
      <div className="portal-page-header">
        <div className="portal-page-title-group">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
            <Link href="/portal/teacher" className="text-secondary" style={{ textDecoration: 'none', fontSize: '0.85rem' }}>
              &larr; Dashboard
            </Link>
          </div>
          <h1 style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Clock size={24} className="text-teal" />
            My Teaching Schedule
          </h1>
          <p>
            Official weekly teaching timetable • {timetableData?.staffName || 'Faculty'} •{' '}
            {timetableData?.academicTermName || 'Current Term'}
          </p>
        </div>

        <button
          onClick={fetchTimetable}
          disabled={isLoading}
          className="btn-secondary"
          style={{ width: 'auto', padding: '0.5rem 1rem' }}
        >
          <RefreshCw size={15} className={isLoading ? 'animate-spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      {error && (
        <div className="glass-card" style={{ padding: '1rem 1.25rem', marginBottom: '1rem', borderColor: 'rgba(239, 68, 68, 0.35)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#FCA5A5' }}>
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        </div>
      )}

      {!isLoading && timetableData && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap', marginBottom: '1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span className={`chip ${timetableData.isPublished ? 'chip-teal' : 'chip-gold'}`}>
              <CheckCircle2 size={12} />
              {timetableData.isPublished ? `Published: ${timetableData.schedule?.name || 'Active Schedule'}` : 'No Published Schedule'}
            </span>
            <span className="chip chip-slate">
              {timetableData.gridSummary.totalAllocations} Teaching Periods / Week
            </span>
          </div>

          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
            <button
              onClick={() => setSelectedDay('ALL')}
              className={selectedDay === 'ALL' ? 'btn-primary' : 'btn-secondary'}
              style={{ width: 'auto', padding: '0.4rem 0.8rem', fontSize: '0.8rem' }}
            >
              All Days
            </button>
            {[1, 2, 3, 4, 5].map((day) => (
              <button
                key={day}
                onClick={() => setSelectedDay(day)}
                className={selectedDay === day ? 'btn-primary' : 'btn-secondary'}
                style={{ width: 'auto', padding: '0.4rem 0.8rem', fontSize: '0.8rem' }}
              >
                {DAY_NAMES[day]}
              </button>
            ))}
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="glass-card" style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
          Loading your teaching schedule...
        </div>
      ) : entries.length === 0 ? (
        <div className="glass-card" style={{ padding: '2.5rem', textAlign: 'center' }}>
          <Calendar size={32} className="text-gold" style={{ margin: '0 auto 0.75rem' }} />
          <h3 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '0.35rem' }}>
            No Teaching Periods Scheduled
          </h3>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', margin: 0 }}>
            {timetableData?.isPublished
              ? 'No periods are currently assigned to your staff profile in the published timetable.'
              : 'The school timetable has not been published for the active term yet.'}
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {displayedDays.map((day) => {
            const dayEntries = entriesByDay.get(day) || [];
            return (
              <div key={day} className="glass-card" style={{ padding: '1.25rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem' }}>
                  <h2 style={{ fontSize: '1rem', fontWeight: 800, margin: 0 }}>{DAY_NAMES[day]}</h2>
                  <span className="chip chip-slate">{dayEntries.length} period{dayEntries.length === 1 ? '' : 's'}</span>
                </div>

                {dayEntries.length === 0 ? (
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', margin: 0 }}>
                    No teaching periods scheduled for {DAY_NAMES[day]}.
                  </p>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '0.75rem' }}>
                    {dayEntries.map((entry) => (
                      <div
                        key={entry.id}
                        style={{
                          padding: '0.9rem',
                          borderRadius: '10px',
                          background: 'rgba(15, 39, 68, 0.55)',
                          border: '1px solid rgba(148, 163, 184, 0.16)',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.4rem',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                          <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#5EEAD4' }}>
                            {formatMinute(entry.startMinute)} – {formatMinute(entry.endMinute)}
                          </span>
                          <span className="chip chip-slate">{entry.periodName || 'Period'}</span>
                        </div>

                        <div style={{ fontWeight: 700, fontSize: '0.95rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          <BookOpen size={14} className="text-gold" />
                          <span>{entry.subjectName || entry.activityName || 'Lesson'}</span>
                        </div>

                        <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          <Users size={13} />
                          <span>
                            {entry.className || 'Class'}
                            {entry.classArmName ? ` (${entry.classArmName})` : ''}
                          </span>
                        </div>

                        {entry.venueName && (
                          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                            <MapPin size={13} />
                            <span>{entry.venueName}</span>
                          </div>
                        )}
                      </div>
                    ))}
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
