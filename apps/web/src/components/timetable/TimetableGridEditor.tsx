'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Calendar,
  Clock,
  MapPin,
  User,
  BookOpen,
  Plus,
  Trash2,
  Edit2,
  Lock,
  Unlock,
  AlertTriangle,
  CheckCircle2,
  Layers,
  ChevronRight,
  Sparkles,
  Info,
  Filter,
  X,
  Coffee,
  Users,
  Building,
  RefreshCw,
} from 'lucide-react';
import {
  TimetableScheduleItem,
  TimetableAllocationEntryItem,
  BellScheduleItem,
  PeriodSlotItem,
  ClassroomVenueItem,
  DayOfWeek,
  PeriodSlotType,
  DAYS_OF_WEEK,
  SLOT_TYPE_LABELS,
} from './timetable-types';
import { apiFetch } from '@/lib/api-client';
import { timetableApi } from './timetable-api';

interface TimetableGridEditorProps {
  schoolId: string;
  selectedSchedule: TimetableScheduleItem | null;
  schedules: TimetableScheduleItem[];
  bellSchedules?: BellScheduleItem[];
  classes: Array<{ id: string; name: string; code?: string; arms?: Array<{ id: string; name: string }> }>;
  subjects: Array<{ id: string; name: string; code: string }>;
  staffMembers: Array<{ id: string; firstName: string; lastName: string; staffNumber?: string }>;
  venues: ClassroomVenueItem[];
  onScheduleSelect: (schedule: TimetableScheduleItem) => void;
  onRefreshSchedule: () => void;
}

export function TimetableGridEditor({
  schoolId,
  selectedSchedule,
  schedules,
  bellSchedules = [],
  classes,
  subjects,
  staffMembers,
  venues,
  onScheduleSelect,
  onRefreshSchedule,
}: TimetableGridEditorProps) {
  // Filters & Selected Class/Arm
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [selectedArmId, setSelectedArmId] = useState<string>('');
  const [entries, setEntries] = useState<TimetableAllocationEntryItem[]>([]);
  const [loadingEntries, setLoadingEntries] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Modal State for Allocation Creation/Edit
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<TimetableAllocationEntryItem | null>(null);
  const [targetSlot, setTargetSlot] = useState<PeriodSlotItem | null>(null);
  const [targetDay, setTargetDay] = useState<DayOfWeek>('MONDAY');

  // Form Fields
  const [formSubjectId, setFormSubjectId] = useState('');
  const [formOfferingId, setFormOfferingId] = useState('');
  const [classOfferings, setClassOfferings] = useState<any[]>([]);
  const [offeringsLoading, setOfferingsLoading] = useState(false);

  useEffect(() => {
    setFormOfferingId('');
    if (!schoolId || !selectedSchedule?.academicYearId || !selectedClassId) {
      setClassOfferings([]);
      return;
    }
    let cancelled = false;
    setOfferingsLoading(true);
    apiFetch<any>(
      `api/v1/class-curriculum/offerings?schoolId=${encodeURIComponent(schoolId)}&academicYearId=${encodeURIComponent(selectedSchedule.academicYearId)}&classId=${encodeURIComponent(selectedClassId)}&status=ACTIVE`
    )
      .then((res: any) => {
        if (cancelled) return;
        const list = Array.isArray(res.data) ? res.data : res.data?.items || [];
        setClassOfferings(list);
      })
      .catch(() => {
        if (!cancelled) setClassOfferings([]);
      })
      .finally(() => {
        if (!cancelled) setOfferingsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [schoolId, selectedSchedule?.academicYearId, selectedClassId]);
  const [formTeacherId, setFormTeacherId] = useState('');
  const [formVenueId, setFormVenueId] = useState('');
  const [formArmId, setFormArmId] = useState('');
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Initialize selected class
  useEffect(() => {
    if (classes.length > 0 && !selectedClassId) {
      setSelectedClassId(classes[0].id);
    }
  }, [classes, selectedClassId]);

  const selectedClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId),
    [classes, selectedClassId]
  );

  const availableArms = useMemo(() => selectedClass?.arms || [], [selectedClass]);

  // Load entries for selected schedule & class
  const loadEntries = useCallback(async () => {
    if (!selectedSchedule || !selectedClassId) {
      setEntries([]);
      return;
    }
    setLoadingEntries(true);
    setError(null);
    try {
      const data = await timetableApi.getEntries(schoolId, selectedSchedule.id, {
        classId: selectedClassId,
        classArmId: selectedArmId || undefined,
      });
      setEntries(data);
    } catch (err: any) {
      setError(err.message || 'Failed to load timetable entries.');
    } finally {
      setLoadingEntries(false);
    }
  }, [schoolId, selectedSchedule, selectedClassId, selectedArmId]);

  useEffect(() => {
    loadEntries();
  }, [loadEntries]);

  // Bell schedule slots
  const slots: PeriodSlotItem[] = useMemo(() => {
    const activeBell =
      (bellSchedules || []).find(
        (b) => b.id === selectedSchedule?.bellScheduleId || b.id === selectedSchedule?.bellSchedule?.id
      ) || (bellSchedules || [])[0];
    const rawSlots: any[] =
      (selectedSchedule?.bellSchedule as any)?.periodSlots ||
      selectedSchedule?.bellSchedule?.slots ||
      (activeBell as any)?.periodSlots ||
      activeBell?.slots ||
      [];
    return [...rawSlots].sort((a, b) => a.periodOrder - b.periodOrder);
  }, [selectedSchedule, bellSchedules]);

  // Days to display (filter out Sunday/Saturday if no slots have them)
  const displayDays: DayOfWeek[] = useMemo(() => {
    return ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY'];
  }, []);

  const isReadOnly = selectedSchedule?.status !== 'DRAFT';

  // Entry lookup map: `${dayOfWeek}:${periodSlotId}` -> Entry
  const entryMatrix = useMemo(() => {
    const map = new Map<string, TimetableAllocationEntryItem>();
    for (const e of entries) {
      // If filtering by specific arm or class-wide
      map.set(`${e.dayOfWeek}:${e.periodSlotId}`, e);
    }
    return map;
  }, [entries]);

  // Workload statistics
  const scheduledCount = entries.filter(
    (e) => e.periodSlot?.slotType === 'LESSON' || !e.periodSlot
  ).length;
  const targetWorkload = 40; // 40-period curriculum standard

  // Open modal to create entry in cell
  const handleCellClick = (slot: PeriodSlotItem, day: DayOfWeek) => {
    if (isReadOnly) return;
    if (slot.slotType !== 'LESSON') return; // Cannot allocate lesson in non-teaching slot

    const existing = entryMatrix.get(`${day}:${slot.id}`);
    if (existing) {
      // Edit mode
      setEditingEntry(existing);
      setTargetSlot(slot);
      setTargetDay(day);
      setFormSubjectId(existing.subjectId);
      setFormOfferingId((existing as any).classSubjectOfferingId || '');
      setFormTeacherId(existing.staffProfileId || '');
      setFormVenueId(existing.venueId || '');
      setFormArmId(existing.classArmId || '');
      setFormError(null);
      setIsModalOpen(true);
    } else {
      // Create mode
      setEditingEntry(null);
      setTargetSlot(slot);
      setTargetDay(day);
      setFormOfferingId('');
      setFormSubjectId(subjects.length > 0 ? subjects[0].id : '');
      setFormTeacherId(staffMembers.length > 0 ? staffMembers[0].id : '');
      setFormVenueId(venues.length > 0 ? venues[0].id : '');
      setFormArmId(selectedArmId || '');
      setFormError(null);
      setIsModalOpen(true);
    }
  };

  // Submit allocation form
  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSchedule || !targetSlot) return;

    if (!formSubjectId) {
      setFormError('Please select a subject.');
      return;
    }

    setFormSubmitting(true);
    setFormError(null);

    try {
      if (editingEntry) {
        // Update existing entry
        await timetableApi.updateEntry(schoolId, selectedSchedule.id, editingEntry.id, {
          subjectId: formSubjectId,
          classSubjectOfferingId: formOfferingId || undefined,
          staffProfileId: formTeacherId || null,
          venueId: formVenueId || null,
          classArmId: formArmId || null,
        } as any);
        setSuccessMsg('Allocation updated successfully.');
      } else {
        if (!formOfferingId) {
          setFormError('Please select a Subject Offering.');
          setFormSubmitting(false);
          return;
        }
        // Create new entry
        await timetableApi.createEntry(schoolId, selectedSchedule.id, {
          classId: selectedClassId,
          classArmId: formArmId || null,
          subjectId: formSubjectId,
          classSubjectOfferingId: formOfferingId,
          staffProfileId: formTeacherId || null,
          venueId: formVenueId || null,
          periodSlotId: targetSlot.id,
          dayOfWeek: targetDay,
          startTime: targetSlot.startTime,
          endTime: targetSlot.endTime,
        } as any);
        setSuccessMsg('Lesson allocation added.');
      }
      setIsModalOpen(false);
      loadEntries();
      onRefreshSchedule();
      setTimeout(() => setSuccessMsg(null), 3500);
    } catch (err: any) {
      setFormError(err.message || 'Failed to save allocation.');
    } finally {
      setFormSubmitting(false);
    }
  };

  // Delete allocation
  const handleDeleteEntry = async () => {
    if (!selectedSchedule || !editingEntry) return;
    if (!window.confirm('Are you sure you want to remove this timetable allocation?')) return;

    setFormSubmitting(true);
    try {
      await timetableApi.deleteEntry(schoolId, selectedSchedule.id, editingEntry.id);
      setIsModalOpen(false);
      setSuccessMsg('Allocation removed.');
      loadEntries();
      onRefreshSchedule();
      setTimeout(() => setSuccessMsg(null), 3500);
    } catch (err: any) {
      setFormError(err.message || 'Failed to delete allocation.');
    } finally {
      setFormSubmitting(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Top Controls & Filter Bar */}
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
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
          {/* Schedule Picker */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Calendar size={18} color="var(--gold-glow)" />
            <label style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
              Schedule:
            </label>
            <select
              data-testid="filter-schedule"
              value={selectedSchedule?.id || ''}
              onChange={(e) => {
                const s = schedules.find((x) => x.id === e.target.value);
                if (s) onScheduleSelect(s);
              }}
              style={{
                background: 'var(--bg-input)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--text-primary)',
                padding: '0.45rem 0.75rem',
                borderRadius: '8px',
                fontSize: '0.85rem',
                fontWeight: 600,
                outline: 'none',
              }}
            >
              {schedules.map((s) => (
                <option key={s.id} value={s.id} style={{ background: '#0A192E', color: '#F8FAFC' }}>
                  {s.name} ({s.status})
                </option>
              ))}
            </select>
          </div>

          {/* Class Picker */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Layers size={18} color="var(--teal-accent)" />
            <label style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
              Class:
            </label>
            <select
              data-testid="filter-class"
              value={selectedClassId}
              onChange={(e) => {
                setSelectedClassId(e.target.value);
                setSelectedArmId('');
              }}
              style={{
                background: 'var(--bg-input)',
                border: '1px solid var(--border-subtle)',
                color: 'var(--text-primary)',
                padding: '0.45rem 0.75rem',
                borderRadius: '8px',
                fontSize: '0.85rem',
                fontWeight: 600,
                outline: 'none',
              }}
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id} style={{ background: '#0A192E', color: '#F8FAFC' }}>
                  {c.name} {c.code ? `(${c.code})` : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Arm Picker */}
          {availableArms.length > 0 && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <label style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
                Arm:
              </label>
              <select
                value={selectedArmId}
                onChange={(e) => setSelectedArmId(e.target.value)}
                style={{
                  background: 'var(--bg-input)',
                  border: '1px solid var(--border-subtle)',
                  color: 'var(--text-primary)',
                  padding: '0.45rem 0.75rem',
                  borderRadius: '8px',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  outline: 'none',
                }}
              >
                <option value="" style={{ background: '#0A192E', color: '#F8FAFC' }}>
                  All Arms (Class-Wide)
                </option>
                {availableArms.map((a) => (
                  <option key={a.id} value={a.id} style={{ background: '#0A192E', color: '#F8FAFC' }}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Right Status Badges & Refresh */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
          {/* Workload Pill */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
              padding: '0.35rem 0.75rem',
              borderRadius: '20px',
              background: scheduledCount >= targetWorkload ? 'rgba(3, 151, 113, 0.15)' : 'rgba(210, 173, 54, 0.15)',
              border: `1px solid ${scheduledCount >= targetWorkload ? '#039771' : '#D2AD36'}`,
              fontSize: '0.75rem',
              fontWeight: 700,
              color: scheduledCount >= targetWorkload ? '#A7F3D0' : '#FDE68A',
            }}
          >
            <Clock size={14} />
            <span>
              {scheduledCount} / {targetWorkload} Periods Scheduled
            </span>
          </div>

          {/* Schedule Status Badge */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.35rem 0.75rem',
              borderRadius: '20px',
              background:
                selectedSchedule?.status === 'PUBLISHED'
                  ? 'rgba(3, 151, 113, 0.2)'
                  : selectedSchedule?.status === 'ARCHIVED'
                    ? 'rgba(148, 163, 184, 0.2)'
                    : 'rgba(210, 173, 54, 0.2)',
              border: `1px solid ${selectedSchedule?.status === 'PUBLISHED'
                ? '#039771'
                : selectedSchedule?.status === 'ARCHIVED'
                  ? '#64748B'
                  : '#D2AD36'
                }`,
              fontSize: '0.75rem',
              fontWeight: 800,
              color:
                selectedSchedule?.status === 'PUBLISHED'
                  ? '#6EE7B7'
                  : selectedSchedule?.status === 'ARCHIVED'
                    ? '#CBD5E1'
                    : '#FCD34D',
            }}
          >
            {isReadOnly ? <Lock size={12} /> : <Unlock size={12} />}
            <span>{selectedSchedule?.status || 'NO SCHEDULE'}</span>
          </div>

          <button
            onClick={loadEntries}
            className="btn-secondary"
            style={{ padding: '0.45rem', borderRadius: '8px' }}
            title="Reload Grid"
          >
            <RefreshCw size={16} className={loadingEntries ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {/* Notifications */}
      {successMsg && (
        <div
          style={{
            padding: '0.75rem 1rem',
            borderRadius: '10px',
            background: 'rgba(16, 185, 129, 0.15)',
            border: '1px solid #10B981',
            color: '#A7F3D0',
            fontSize: '0.85rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <CheckCircle2 size={16} />
          <span>{successMsg}</span>
        </div>
      )}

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

      {isReadOnly && (
        <div
          style={{
            padding: '0.65rem 1rem',
            borderRadius: '10px',
            background: 'rgba(30, 58, 138, 0.25)',
            border: '1px solid #3B82F6',
            color: '#BFDBFE',
            fontSize: '0.8rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <Info size={16} color="#60A5FA" />
          <span>
            This schedule is <strong>{selectedSchedule?.status}</strong>. Grid allocations are immutable.
            Switch to a DRAFT schedule or trigger revision generation to modify entries.
          </span>
        </div>
      )}

      {/* Timetable Grid Table */}
      <div
        className="glass-panel"
        style={{
          padding: '1.25rem',
          overflowX: 'auto',
          borderRadius: '16px',
        }}
      >
        {slots.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-secondary)' }}>
            <Clock size={36} color="var(--gold-glow)" style={{ margin: '0 auto 1rem' }} />
            <h4 style={{ fontWeight: 700, fontSize: '1.1rem' }}>No Period Slots Configured</h4>
            <p style={{ fontSize: '0.85rem', marginTop: '0.25rem' }}>
              The selected schedule does not have a linked bell schedule or period slots.
            </p>
          </div>
        ) : (
          <table
            style={{
              width: '100%',
              borderCollapse: 'collapse',
              minWidth: '850px',
            }}
          >
            <thead>
              <tr style={{ borderBottom: '2px solid var(--border-card)' }}>
                <th
                  style={{
                    width: '130px',
                    padding: '0.75rem 0.5rem',
                    textAlign: 'left',
                    color: 'var(--text-secondary)',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                  }}
                >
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
                      letterSpacing: '0.04em',
                    }}
                  >
                    {day}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {slots.map((slot) => {
                const isLesson = slot.slotType === 'LESSON';
                const isBreak = slot.slotType === 'BREAK';
                const isAssembly = slot.slotType === 'ASSEMBLY';
                const isHomeroom = slot.slotType === 'HOMEROOM';

                return (
                  <tr
                    key={slot.id}
                    style={{
                      borderBottom: '1px solid var(--border-subtle)',
                      background: !isLesson ? 'rgba(15, 23, 42, 0.45)' : 'transparent',
                    }}
                  >
                    {/* Period Time Header */}
                    <td
                      style={{
                        padding: '0.75rem 0.5rem',
                        verticalAlign: 'top',
                        borderRight: '1px solid var(--border-subtle)',
                      }}
                    >
                      <div style={{ fontWeight: 700, fontSize: '0.85rem', color: 'var(--text-primary)' }}>
                        {slot.name}
                      </div>
                      <div
                        style={{
                          fontSize: '0.72rem',
                          color: 'var(--text-muted)',
                          marginTop: '2px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '3px',
                        }}
                      >
                        <Clock size={11} />
                        <span>
                          {slot.startTime} - {slot.endTime}
                        </span>
                      </div>
                      <span
                        style={{
                          display: 'inline-block',
                          fontSize: '0.65rem',
                          marginTop: '4px',
                          padding: '1px 5px',
                          borderRadius: '4px',
                          background: isLesson
                            ? 'rgba(20, 184, 166, 0.15)'
                            : isBreak
                              ? 'rgba(245, 158, 11, 0.15)'
                              : 'rgba(99, 102, 241, 0.15)',
                          color: isLesson ? '#5EEAD4' : isBreak ? '#FDE68A' : '#C7D2FE',
                          fontWeight: 600,
                        }}
                      >
                        {slot.activityType?.name || SLOT_TYPE_LABELS[slot.slotType] || slot.slotType}
                      </span>
                    </td>

                    {/* Day Cells */}
                    {displayDays.map((day) => {
                      const entry = entryMatrix.get(`${day}:${slot.id}`);

                      // If Non-Teaching Slot
                      if (!isLesson) {
                        return (
                          <td
                            key={day}
                            style={{
                              padding: '0.75rem 0.5rem',
                              textAlign: 'center',
                              background: 'rgba(15, 23, 42, 0.55)',
                              borderRight: '1px solid var(--border-subtle)',
                            }}
                          >
                            <div
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                                color: 'var(--text-muted)',
                                fontSize: '0.75rem',
                                fontStyle: 'italic',
                              }}
                            >
                              {slot.activityType?.name ? (
                                <span>{slot.activityType.name}</span>
                              ) : isBreak ? (
                                <>
                                  <Coffee size={14} color="#F59E0B" />
                                  <span>Break / Lunch</span>
                                </>
                              ) : isAssembly ? (
                                <>
                                  <Users size={14} color="#6366F1" />
                                  <span>Assembly</span>
                                </>
                              ) : (
                                <span>{slot.name}</span>
                              )}
                            </div>
                          </td>
                        );
                      }

                      // Lesson Teaching Slot
                      return (
                        <td
                          key={day}
                          data-testid={`grid-cell-${day}-${slot.periodOrder}`}
                          onClick={() => handleCellClick(slot, day)}
                          style={{
                            padding: '0.5rem',
                            verticalAlign: 'top',
                            borderRight: '1px solid var(--border-subtle)',
                            cursor: isReadOnly ? 'default' : 'pointer',
                            transition: 'background 0.15s ease',
                          }}
                          className={!isReadOnly ? 'hover:bg-slate-800/40' : ''}
                        >
                          {entry ? (
                            <div
                              style={{
                                background: 'rgba(30, 41, 59, 0.85)',
                                border: '1px solid rgba(20, 184, 166, 0.35)',
                                borderRadius: '8px',
                                padding: '0.55rem',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '0.25rem',
                                boxShadow: '0 2px 5px rgba(0,0,0,0.2)',
                              }}
                            >
                              <div
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  gap: '0.25rem',
                                }}
                              >
                                <span
                                  style={{
                                    fontWeight: 700,
                                    fontSize: '0.82rem',
                                    color: '#F8FAFC',
                                  }}
                                >
                                  {entry.subject?.name || 'Subject'}
                                </span>
                                {entry.classArm && (
                                  <span
                                    style={{
                                      fontSize: '0.65rem',
                                      padding: '1px 5px',
                                      borderRadius: '4px',
                                      background: 'rgba(217, 119, 6, 0.25)',
                                      color: '#FDE68A',
                                      fontWeight: 700,
                                    }}
                                  >
                                    {entry.classArm.name}
                                  </span>
                                )}
                              </div>

                              <div
                                style={{
                                  fontSize: '0.72rem',
                                  color: 'var(--text-secondary)',
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                }}
                              >
                                <User size={12} color="var(--gold-glow)" />
                                <span>
                                  {entry.teacher
                                    ? `${entry.teacher.firstName} ${entry.teacher.lastName}`
                                    : 'No teacher'}
                                </span>
                              </div>

                              <div
                                style={{
                                  fontSize: '0.7rem',
                                  color: '#94A3B8',
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                }}
                              >
                                <MapPin size={11} color="#14B8A6" />
                                <span>{entry.venue?.name || 'No venue'}</span>
                              </div>
                            </div>
                          ) : (
                            <div
                              style={{
                                height: '58px',
                                borderRadius: '8px',
                                border: '1px dashed rgba(255, 255, 255, 0.1)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                color: 'var(--text-muted)',
                                fontSize: '0.75rem',
                              }}
                            >
                              {!isReadOnly && (
                                <span style={{ opacity: 0.5, display: 'flex', alignItems: 'center', gap: '3px' }}>
                                  <Plus size={12} /> Add
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Allocation Edit / Create Modal */}
      {isModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.75)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 100,
            padding: '1rem',
          }}
        >
          <div
            className="glass-panel"
            style={{
              width: '100%',
              maxWidth: '480px',
              padding: '1.5rem',
              borderRadius: '16px',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '1rem',
                borderBottom: '1px solid var(--border-subtle)',
                paddingBottom: '0.75rem',
              }}
            >
              <div>
                <h3 style={{ fontSize: '1.15rem', fontWeight: 800 }}>
                  {editingEntry ? 'Edit Allocation' : 'Add Timetable Allocation'}
                </h3>
                <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                  {targetDay} • {targetSlot?.name} ({targetSlot?.startTime} - {targetSlot?.endTime})
                </p>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="btn-secondary"
                style={{ padding: '0.35rem', borderRadius: '8px' }}
              >
                <X size={18} />
              </button>
            </div>

            {formError && (
              <div
                style={{
                  padding: '0.65rem 0.85rem',
                  borderRadius: '8px',
                  background: 'rgba(239, 68, 68, 0.15)',
                  border: '1px solid #EF4444',
                  color: '#FCA5A5',
                  fontSize: '0.8rem',
                  marginBottom: '1rem',
                }}
              >
                {formError}
              </div>
            )}

            <form onSubmit={handleSaveEntry} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {/* Subject */}
              <div>
                <label style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
                  Subject *
                </label>
                <select
                  data-testid="modal-subject-select"
                  value={formOfferingId}
                  onChange={(e) => {
                    const oid = e.target.value;
                    setFormOfferingId(oid);
                    const matched = classOfferings.find((o) => o.id === oid);
                    if (matched?.subjectId) setFormSubjectId(matched.subjectId);
                  }}
                  required={!editingEntry}
                  style={{
                    width: '100%',
                    marginTop: '0.35rem',
                    padding: '0.55rem 0.75rem',
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '8px',
                    color: 'var(--text-primary)',
                    fontSize: '0.85rem',
                  }}
                >
                  <option value="" disabled>
                    Select Subject
                  </option>
                  {subjects.map((sub) => (
                    <option key={sub.id} value={sub.id} style={{ background: '#0A192E', color: '#F8FAFC' }}>
                      {sub.name} ({sub.code})
                    </option>
                  ))}
                </select>
              </div>

              {/* Teacher */}
              <div>
                <label style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
                  Teacher
                </label>
                <select
                  data-testid="modal-teacher-select"
                  value={formTeacherId}
                  onChange={(e) => setFormTeacherId(e.target.value)}
                  style={{
                    width: '100%',
                    marginTop: '0.35rem',
                    padding: '0.55rem 0.75rem',
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '8px',
                    color: 'var(--text-primary)',
                    fontSize: '0.85rem',
                  }}
                >
                  <option value="" style={{ background: '#0A192E', color: '#F8FAFC' }}>
                    Unassigned Teacher
                  </option>
                  {staffMembers.map((staff) => (
                    <option key={staff.id} value={staff.id} style={{ background: '#0A192E', color: '#F8FAFC' }}>
                      {staff.firstName} {staff.lastName} {staff.staffNumber ? `(${staff.staffNumber})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* Venue */}
              <div>
                <label style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
                  Classroom / Venue
                </label>
                <select
                  data-testid="modal-venue-select"
                  value={formVenueId}
                  onChange={(e) => setFormVenueId(e.target.value)}
                  style={{
                    width: '100%',
                    marginTop: '0.35rem',
                    padding: '0.55rem 0.75rem',
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '8px',
                    color: 'var(--text-primary)',
                    fontSize: '0.85rem',
                  }}
                >
                  <option value="" style={{ background: '#0A192E', color: '#F8FAFC' }}>
                    Unassigned Venue
                  </option>
                  {venues.map((v) => (
                    <option key={v.id} value={v.id} style={{ background: '#0A192E', color: '#F8FAFC' }}>
                      {v.name} {v.capacity ? `(Cap: ${v.capacity})` : ''} — {v.type}
                    </option>
                  ))}
                </select>
              </div>

              {/* Class Arm Scope */}
              {availableArms.length > 0 && (
                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
                    Arm Scope
                  </label>
                  <select
                    value={formArmId}
                    onChange={(e) => setFormArmId(e.target.value)}
                    style={{
                      width: '100%',
                      marginTop: '0.35rem',
                      padding: '0.55rem 0.75rem',
                      background: 'var(--bg-input)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: '8px',
                      color: 'var(--text-primary)',
                      fontSize: '0.85rem',
                    }}
                  >
                    <option value="" style={{ background: '#0F172A', color: '#FFF' }}>
                      Class-Wide (All Arms)
                    </option>
                    {availableArms.map((a) => (
                      <option key={a.id} value={a.id} style={{ background: '#0F172A', color: '#FFF' }}>
                        Specific Arm: {a.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Actions */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: editingEntry ? 'space-between' : 'flex-end',
                  alignItems: 'center',
                  marginTop: '0.5rem',
                }}
              >
                {editingEntry && (
                  <button
                    data-testid="modal-delete-btn"
                    type="button"
                    onClick={handleDeleteEntry}
                    disabled={formSubmitting}
                    className="btn-danger"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      padding: '0.5rem 0.85rem',
                      fontSize: '0.82rem',
                    }}
                  >
                    <Trash2 size={15} />
                    <span>Remove</span>
                  </button>
                )}

                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="btn-secondary"
                    style={{ padding: '0.5rem 0.85rem', fontSize: '0.82rem' }}
                  >
                    Cancel
                  </button>
                  <button
                    data-testid="modal-submit-btn"
                    type="submit"
                    disabled={formSubmitting}
                    className="btn-primary"
                    style={{ padding: '0.5rem 1.15rem', fontSize: '0.82rem', fontWeight: 700 }}
                  >
                    {formSubmitting ? 'Saving...' : editingEntry ? 'Update' : 'Add Allocation'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
