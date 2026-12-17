'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Clock,
  Plus,
  Trash2,
  Edit2,
  Check,
  X,
  AlertTriangle,
  CheckCircle2,
  Layers,
  Coffee,
  Users,
  Star,
  StarOff,
  Tag,
} from 'lucide-react';
import {
  BellScheduleItem,
  PeriodSlotItem,
  PeriodSlotType,
  TimetableActivityTypeItem,
  SLOT_TYPE_LABELS,
} from './timetable-types';
import { timetableApi } from './timetable-api';

interface BellScheduleManagerProps {
  schoolId: string;
  bellSchedules: BellScheduleItem[];
  academicYearId: string;
  campusId?: string;
  isAdmin: boolean;
  onRefresh: () => void;
}

interface SlotDraft {
  name: string;
  periodOrder: number;
  slotType: PeriodSlotType;
  activityTypeId?: string | null;
  startTime: string;
  endTime: string;
}

export function BellScheduleManager({
  schoolId,
  bellSchedules,
  academicYearId,
  campusId,
  isAdmin,
  onRefresh,
}: BellScheduleManagerProps) {
  const [selectedBell, setSelectedBell] = useState<BellScheduleItem | null>(
    bellSchedules[0] || null
  );

  // Modal State
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [formName, setFormName] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formIsDefault, setFormIsDefault] = useState(false);

  // Default slots template (8 teaching periods + 2 breaks = 10 slots)
  const defaultSlotsTemplate: SlotDraft[] = [
    { name: 'Period 1', periodOrder: 1, slotType: 'LESSON', startTime: '08:00', endTime: '08:45' },
    { name: 'Period 2', periodOrder: 2, slotType: 'LESSON', startTime: '08:45', endTime: '09:30' },
    { name: 'Period 3', periodOrder: 3, slotType: 'LESSON', startTime: '09:30', endTime: '10:15' },
    { name: 'Morning Recess', periodOrder: 4, slotType: 'BREAK', startTime: '10:15', endTime: '10:45' },
    { name: 'Period 4', periodOrder: 5, slotType: 'LESSON', startTime: '10:45', endTime: '11:30' },
    { name: 'Period 5', periodOrder: 6, slotType: 'LESSON', startTime: '11:30', endTime: '12:15' },
    { name: 'Period 6', periodOrder: 7, slotType: 'LESSON', startTime: '12:15', endTime: '13:00' },
    { name: 'Lunch Break', periodOrder: 8, slotType: 'BREAK', startTime: '13:00', endTime: '13:45' },
    { name: 'Period 7', periodOrder: 9, slotType: 'LESSON', startTime: '13:45', endTime: '14:30' },
    { name: 'Period 8', periodOrder: 10, slotType: 'LESSON', startTime: '14:30', endTime: '15:15' },
  ];

  const [formSlots, setFormSlots] = useState<SlotDraft[]>(defaultSlotsTemplate);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // School Custom Activity Types State
  const [activityTypes, setActivityTypes] = useState<TimetableActivityTypeItem[]>([]);
  const [isActivitiesModalOpen, setIsActivitiesModalOpen] = useState(false);
  const [activityNameInput, setActivityNameInput] = useState('');
  const [activityBehaviorInput, setActivityBehaviorInput] = useState<PeriodSlotType>('HOMEROOM');
  const [activityModalError, setActivityModalError] = useState<string | null>(null);
  const [activitySaving, setActivitySaving] = useState(false);

  const loadActivityTypes = useCallback(async () => {
    if (!schoolId) return;
    try {
      const list = await timetableApi.getActivityTypes(schoolId);
      setActivityTypes(list);
    } catch (err) {
      console.error('Failed to load timetable activity types:', err);
    }
  }, [schoolId]);

  useEffect(() => {
    loadActivityTypes();
  }, [loadActivityTypes]);

  const handleCreateActivityType = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = activityNameInput.trim();
    if (!cleanName) {
      setActivityModalError('Activity name is required.');
      return;
    }
    setActivitySaving(true);
    setActivityModalError(null);
    try {
      await timetableApi.createActivityType(schoolId, {
        name: cleanName,
        baseSlotType: activityBehaviorInput,
      });
      setActivityNameInput('');
      await loadActivityTypes();
      setMessage(`Custom activity "${cleanName}" added.`);
      setTimeout(() => setMessage(null), 3500);
    } catch (err: any) {
      setActivityModalError(err.message || 'Failed to create custom activity.');
    } finally {
      setActivitySaving(false);
    }
  };

  const handleDeactivateActivityType = async (activity: TimetableActivityTypeItem) => {
    setActivitySaving(true);
    setActivityModalError(null);
    try {
      await timetableApi.deactivateActivityType(schoolId, activity.id);
      await loadActivityTypes();
      setMessage(`Custom activity "${activity.name}" deactivated.`);
      setTimeout(() => setMessage(null), 3500);
    } catch (err: any) {
      setActivityModalError(err.message || 'Failed to deactivate activity.');
    } finally {
      setActivitySaving(false);
    }
  };

  const handleSlotTypeSelect = (index: number, rawValue: string) => {
    const next = [...formSlots];
    if (rawValue.startsWith('custom:')) {
      const customId = rawValue.slice('custom:'.length);
      const found = activityTypes.find((a) => a.id === customId);
      if (found) {
        next[index] = {
          ...next[index],
          slotType: found.baseSlotType,
          activityTypeId: found.id,
        };
      }
    } else {
      next[index] = {
        ...next[index],
        slotType: rawValue as PeriodSlotType,
        activityTypeId: null,
      };
    }
    setFormSlots(next);
  };

  // Slot editing helpers
  const handleSlotChange = (index: number, field: keyof SlotDraft, val: any) => {
    const next = [...formSlots];
    next[index] = { ...next[index], [field]: val };
    setFormSlots(next);
  };

  const handleAddSlot = () => {
    const last = formSlots[formSlots.length - 1];
    const newOrder = formSlots.length + 1;
    let newStart = '15:15';
    let newEnd = '16:00';
    if (last) {
      newStart = last.endTime;
      // add 45 minutes roughly
      const [h, m] = newStart.split(':').map(Number);
      const totalMin = h * 60 + m + 45;
      const endH = String(Math.floor(totalMin / 60)).padStart(2, '0');
      const endM = String(totalMin % 60).padStart(2, '0');
      newEnd = `${endH}:${endM}`;
    }

    setFormSlots([
      ...formSlots,
      {
        name: `Period ${newOrder}`,
        periodOrder: newOrder,
        slotType: 'LESSON',
        startTime: newStart,
        endTime: newEnd,
      },
    ]);
  };

  const handleRemoveSlot = (index: number) => {
    const next = formSlots.filter((_, i) => i !== index);
    // re-index periodOrder
    const reindexed = next.map((s, i) => ({ ...s, periodOrder: i + 1 }));
    setFormSlots(reindexed);
  };

  // Validation
  const validateSlots = (slotsToVal: SlotDraft[]): string | null => {
    if (slotsToVal.length === 0) return 'At least one period slot is required.';
    for (const s of slotsToVal) {
      if (!s.name.trim()) return 'All period slots must have a name.';
      if (!s.startTime || !s.endTime) return 'Start and End time are required for each slot.';
      const [sh, sm] = s.startTime.split(':').map(Number);
      const [eh, em] = s.endTime.split(':').map(Number);
      const startMin = sh * 60 + sm;
      const endMin = eh * 60 + em;
      if (startMin >= endMin) {
        return `Slot "${s.name}": startTime (${s.startTime}) must be strictly earlier than endTime (${s.endTime}).`;
      }
    }
    return null;
  };

  const handleCreateBellSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) {
      setError('Schedule name is required.');
      return;
    }

    const validationErr = validateSlots(formSlots);
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const created = await timetableApi.createBellSchedule(schoolId, {
        academicYearId,
        campusId: campusId || undefined,
        name: formName.trim(),
        description: formDesc.trim() || undefined,
        isDefault: formIsDefault,
        slots: formSlots,
      });

      setMessage(`Bell schedule "${created.name}" created with ${created.slots?.length ?? (created as any).periodSlots?.length ?? 0} period slots.`);
      setIsCreateModalOpen(false);
      onRefresh();
      setSelectedBell(created);
      setTimeout(() => setMessage(null), 3500);
    } catch (err: any) {
      setError(err.message || 'Failed to create bell schedule.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteBellSchedule = async (id: string, name: string) => {
    if (!window.confirm(`Delete bell schedule "${name}"? Existing timetable schedules using it will be affected.`)) {
      return;
    }
    setSubmitting(true);
    try {
      await timetableApi.deleteBellSchedule(schoolId, id);
      setMessage(`Bell schedule "${name}" deleted.`);
      onRefresh();
      if (selectedBell?.id === id) {
        setSelectedBell(bellSchedules.find((b) => b.id !== id) || null);
      }
      setTimeout(() => setMessage(null), 3000);
    } catch (err: any) {
      setError(err.message || 'Failed to delete bell schedule.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Header Bar */}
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
          <h2 style={{ fontSize: '1.2rem', fontWeight: 800 }}>Bell Schedules & Period Slots</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.82rem', marginTop: '2px' }}>
            Configure daily time windows, teaching lessons, recess breaks, and assembly allocations.
          </p>
        </div>

        {isAdmin && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              data-testid="manage-activities-btn"
              onClick={() => {
                setActivityModalError(null);
                setIsActivitiesModalOpen(true);
              }}
              className="btn-secondary"
              style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.55rem 0.95rem' }}
            >
              <Tag size={15} />
              <span>Manage Activities ({activityTypes.length})</span>
            </button>
            <button
              data-testid="create-bell-btn"
              onClick={() => {
                setFormName('');
                setFormDesc('');
                setFormIsDefault(bellSchedules.length === 0);
                setFormSlots(defaultSlotsTemplate);
                setError(null);
                setIsCreateModalOpen(true);
              }}
              className="btn-primary"
              style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.55rem 1rem' }}
            >
              <Plus size={16} />
              <span>New Bell Schedule</span>
            </button>
          </div>
        )}
      </div>

      {/* Messages */}
      {message && (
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
          <span>{message}</span>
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

      {/* Main Layout: List of Bell Schedules on Left, Period Slot Table on Right */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(260px, 1fr) 2fr', gap: '1.25rem' }}>
        {/* Left: Bell Schedule Cards */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {bellSchedules.map((bell) => {
            const isSelected = selectedBell?.id === bell.id;
            return (
              <div
                key={bell.id}
                onClick={() => setSelectedBell(bell)}
                className="glass-panel"
                style={{
                  padding: '1rem',
                  cursor: 'pointer',
                  border: isSelected ? '2px solid var(--gold-glow)' : '1px solid var(--border-subtle)',
                  background: isSelected ? 'rgba(15, 39, 68, 0.95)' : 'var(--bg-card)',
                  transition: 'all 0.15s ease',
                  borderRadius: '12px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <h4 style={{ fontWeight: 800, fontSize: '0.95rem', color: 'var(--text-primary)' }}>
                    {bell.name}
                  </h4>
                  {bell.isDefault && (
                    <span
                      style={{
                        fontSize: '0.65rem',
                        fontWeight: 800,
                        padding: '1px 6px',
                        borderRadius: '10px',
                        background: 'rgba(245, 158, 11, 0.2)',
                        color: '#FDE68A',
                        border: '1px solid rgba(245, 158, 11, 0.4)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '2px',
                      }}
                    >
                      <Star size={10} fill="#FDE68A" /> Default
                    </span>
                  )}
                </div>

                {bell.description && (
                  <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }}>
                    {bell.description}
                  </p>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.75rem' }}>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    {(bell.slots || (bell as any).periodSlots || []).length} Period Slots
                  </span>

                  {isAdmin && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteBellSchedule(bell.id, bell.name);
                      }}
                      className="btn-danger"
                      style={{ padding: '0.3rem 0.5rem', borderRadius: '6px', fontSize: '0.7rem' }}
                      title="Delete Bell Schedule"
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Right: Period Slots Table */}
        <div className="glass-panel" style={{ padding: '1.25rem', borderRadius: '16px' }}>
          {selectedBell ? (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                <div>
                  <h3 style={{ fontSize: '1.1rem', fontWeight: 800 }}>{selectedBell.name} — Period Slots</h3>
                  <p style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                    Ordered breakdown of daily periods, time windows, and teaching types.
                  </p>
                </div>
              </div>

              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-subtle)', textAlign: 'left', color: 'var(--text-secondary)', fontSize: '0.75rem' }}>
                    <th style={{ padding: '0.65rem 0.5rem', width: '60px' }}>ORDER</th>
                    <th style={{ padding: '0.65rem 0.5rem' }}>SLOT NAME</th>
                    <th style={{ padding: '0.65rem 0.5rem' }}>TYPE</th>
                    <th style={{ padding: '0.65rem 0.5rem' }}>START TIME</th>
                    <th style={{ padding: '0.65rem 0.5rem' }}>END TIME</th>
                    <th style={{ padding: '0.65rem 0.5rem' }}>DURATION</th>
                  </tr>
                </thead>
                <tbody>
                  {[...(selectedBell.slots || (selectedBell as any).periodSlots || [])]
                    .sort((a, b) => a.periodOrder - b.periodOrder)
                    .map((slot) => {
                      const isLesson = slot.slotType === 'LESSON';
                      const durationMin = slot.endMinute - slot.startMinute;
                      return (
                        <tr key={slot.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                          <td style={{ padding: '0.65rem 0.5rem', fontWeight: 800, color: 'var(--gold-glow)', fontSize: '0.85rem' }}>
                            #{slot.periodOrder}
                          </td>
                          <td style={{ padding: '0.65rem 0.5rem', fontWeight: 700, fontSize: '0.85rem' }}>
                            {slot.name}
                          </td>
                          <td style={{ padding: '0.65rem 0.5rem' }}>
                            <span
                              style={{
                                fontSize: '0.7rem',
                                padding: '2px 7px',
                                borderRadius: '4px',
                                fontWeight: 700,
                                background: isLesson
                                  ? 'rgba(20, 184, 166, 0.15)'
                                  : 'rgba(245, 158, 11, 0.15)',
                                color: isLesson ? '#039771' : '#FDE68A',
                              }}
                            >
                              {slot.activityType?.name || SLOT_TYPE_LABELS[slot.slotType] || slot.slotType}
                            </span>
                          </td>
                          <td style={{ padding: '0.65rem 0.5rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                            {slot.startTime}
                          </td>
                          <td style={{ padding: '0.65rem 0.5rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                            {slot.endTime}
                          </td>
                          <td style={{ padding: '0.65rem 0.5rem', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                            {durationMin} mins
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          ) : (
            <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-secondary)' }}>
              Select a bell schedule on the left to inspect period slots.
            </div>
          )}
        </div>
      </div>

      {/* CREATE BELL SCHEDULE MODAL */}
      {isCreateModalOpen && (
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
              maxWidth: '680px',
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: '1.5rem',
              borderRadius: '16px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h3 style={{ fontSize: '1.2rem', fontWeight: 800 }}>Create New Bell Schedule</h3>
              <button onClick={() => setIsCreateModalOpen(false)} className="btn-secondary" style={{ padding: '0.35rem' }}>
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateBellSchedule} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Schedule Name *</label>
                  <input
                    data-testid="bell-name-input"
                    type="text"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="e.g. Standard 40-Period Secondary Schedule"
                    required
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
                  />
                </div>

                <div style={{ display: 'flex', alignItems: 'center', paddingTop: '1.5rem' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={formIsDefault}
                      onChange={(e) => setFormIsDefault(e.target.checked)}
                    />
                    <span style={{ fontWeight: 600 }}>Set as Default Bell Schedule</span>
                  </label>
                </div>
              </div>

              {/* Slot Table Builder */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                  <label style={{ fontSize: '0.85rem', fontWeight: 800, color: 'var(--gold-light)' }}>
                    Period Slots Configuration ({formSlots.length} slots)
                  </label>
                  <button
                    type="button"
                    onClick={handleAddSlot}
                    className="btn-secondary"
                    style={{ padding: '0.35rem 0.75rem', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '4px' }}
                  >
                    <Plus size={13} />
                    <span>Add Slot</span>
                  </button>
                </div>

                <div style={{ maxHeight: '300px', overflowY: 'auto', border: '1px solid var(--border-subtle)', borderRadius: '8px' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                    <thead>
                      <tr style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border-subtle)', textAlign: 'left', color: 'var(--text-secondary)' }}>
                        <th style={{ padding: '0.5rem', width: '45px' }}>#</th>
                        <th style={{ padding: '0.5rem' }}>Name</th>
                        <th style={{ padding: '0.5rem', width: '110px' }}>Type</th>
                        <th style={{ padding: '0.5rem', width: '90px' }}>Start</th>
                        <th style={{ padding: '0.5rem', width: '90px' }}>End</th>
                        <th style={{ padding: '0.5rem', width: '40px' }}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {formSlots.map((slot, idx) => (
                        <tr key={idx} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                          <td style={{ padding: '0.4rem 0.5rem', fontWeight: 700 }}>{idx + 1}</td>
                          <td style={{ padding: '0.4rem 0.5rem' }}>
                            <input
                              type="text"
                              value={slot.name}
                              onChange={(e) => handleSlotChange(idx, 'name', e.target.value)}
                              style={{
                                width: '100%',
                                padding: '0.35rem 0.5rem',
                                background: 'var(--bg-input)',
                                border: '1px solid var(--border-subtle)',
                                borderRadius: '4px',
                                color: 'var(--text-primary)',
                                fontSize: '0.8rem',
                              }}
                            />
                          </td>
                          <td style={{ padding: '0.4rem 0.5rem' }}>
                            <select
                              value={slot.activityTypeId ? `custom:${slot.activityTypeId}` : slot.slotType}
                              onChange={(e) => handleSlotTypeSelect(idx, e.target.value)}
                              style={{
                                width: '100%',
                                padding: '0.35rem 0.4rem',
                                background: 'var(--bg-input)',
                                border: '1px solid var(--border-subtle)',
                                borderRadius: '4px',
                                color: 'var(--text-primary)',
                                fontSize: '0.78rem',
                              }}
                            >
                              <optgroup label="Built-in Types">
                                <option value="LESSON">Lesson</option>
                                <option value="BREAK">Break</option>
                                <option value="ASSEMBLY">Assembly</option>
                                <option value="HOMEROOM">Homeroom</option>
                              </optgroup>
                              {activityTypes.length > 0 && (
                                <optgroup label="School Custom Activities">
                                  {activityTypes.map((act) => (
                                    <option key={act.id} value={`custom:${act.id}`}>
                                      {act.name} ({act.baseSlotType === 'LESSON' ? 'Allocatable' : 'Block'})
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                            </select>
                          </td>
                          <td style={{ padding: '0.4rem 0.5rem' }}>
                            <input
                              type="text"
                              value={slot.startTime}
                              onChange={(e) => handleSlotChange(idx, 'startTime', e.target.value)}
                              placeholder="08:00"
                              style={{
                                width: '100%',
                                padding: '0.35rem 0.5rem',
                                background: 'var(--bg-input)',
                                border: '1px solid var(--border-subtle)',
                                borderRadius: '4px',
                                color: 'var(--text-primary)',
                                fontSize: '0.8rem',
                              }}
                            />
                          </td>
                          <td style={{ padding: '0.4rem 0.5rem' }}>
                            <input
                              type="text"
                              value={slot.endTime}
                              onChange={(e) => handleSlotChange(idx, 'endTime', e.target.value)}
                              placeholder="08:45"
                              style={{
                                width: '100%',
                                padding: '0.35rem 0.5rem',
                                background: 'var(--bg-input)',
                                border: '1px solid var(--border-subtle)',
                                borderRadius: '4px',
                                color: 'var(--text-primary)',
                                fontSize: '0.8rem',
                              }}
                            />
                          </td>
                          <td style={{ padding: '0.4rem 0.5rem', textAlign: 'center' }}>
                            {formSlots.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveSlot(idx)}
                                style={{ background: 'transparent', border: 'none', color: '#EF4444', cursor: 'pointer' }}
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.5rem' }}>
                <button type="button" onClick={() => setIsCreateModalOpen(false)} className="btn-secondary" style={{ padding: '0.5rem 0.85rem' }}>
                  Cancel
                </button>
                <button data-testid="bell-submit-btn" type="submit" disabled={submitting} className="btn-primary" style={{ padding: '0.5rem 1.15rem', fontWeight: 700 }}>
                  {submitting ? 'Creating...' : 'Save Bell Schedule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MANAGE SCHOOL CUSTOM ACTIVITIES MODAL */}
      {isActivitiesModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.78)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 110,
            padding: '1rem',
          }}
        >
          <div className="glass-panel" style={{ width: '100%', maxWidth: '540px', padding: '1.5rem', borderRadius: '16px', maxHeight: '88vh', overflowY: 'auto' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <div>
                <h3 style={{ fontSize: '1.1rem', fontWeight: 800 }}>Manage School Activities</h3>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                  Add custom period slot activities (e.g. Sport, Science Practical, Clubs) and choose whether subjects/teachers can be scheduled into them.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsActivitiesModalOpen(false)}
                className="btn-secondary"
                style={{ padding: '0.35rem' }}
              >
                <X size={18} />
              </button>
            </div>

            {activityModalError && (
              <div
                role="alert"
                style={{
                  marginBottom: '1rem',
                  padding: '0.65rem 0.85rem',
                  borderRadius: '10px',
                  background: 'rgba(239, 68, 68, 0.16)',
                  border: '1px solid #EF4444',
                  color: '#FCA5A5',
                  fontSize: '0.8rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                }}
              >
                <AlertTriangle size={15} style={{ flexShrink: 0 }} />
                <span>{activityModalError}</span>
              </div>
            )}

            <form onSubmit={handleCreateActivityType} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginBottom: '1.25rem', padding: '0.9rem', borderRadius: '10px', border: '1px solid var(--border-subtle)', background: 'rgba(15, 23, 42, 0.45)' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Activity Name *</label>
                  <input
                    data-testid="activity-name-input"
                    type="text"
                    value={activityNameInput}
                    onChange={(e) => setActivityNameInput(e.target.value)}
                    placeholder="e.g. Sport, Science Practical"
                    maxLength={60}
                    style={{
                      width: '100%',
                      marginTop: '0.3rem',
                      padding: '0.5rem 0.65rem',
                      background: 'var(--bg-input)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: '8px',
                      color: 'var(--text-primary)',
                      fontSize: '0.82rem',
                    }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Scheduling Behavior *</label>
                  <select
                    data-testid="activity-behavior-select"
                    value={activityBehaviorInput}
                    onChange={(e) => setActivityBehaviorInput(e.target.value as PeriodSlotType)}
                    style={{
                      width: '100%',
                      marginTop: '0.3rem',
                      padding: '0.5rem 0.65rem',
                      background: 'var(--bg-input)',
                      border: '1px solid var(--border-subtle)',
                      borderRadius: '8px',
                      color: 'var(--text-primary)',
                      fontSize: '0.82rem',
                    }}
                  >
                    <option value="HOMEROOM">Non-Teaching Block (Whole School / Cohort)</option>
                    <option value="LESSON">Allocatable (Assign Subject / Teacher / Venue)</option>
                    <option value="BREAK">Break / Recess Window</option>
                  </select>
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  data-testid="activity-submit-btn"
                  type="submit"
                  disabled={activitySaving}
                  className="btn-primary"
                  style={{ padding: '0.45rem 0.95rem', fontSize: '0.8rem', fontWeight: 700 }}
                >
                  {activitySaving ? 'Saving...' : 'Add Activity'}
                </button>
              </div>
            </form>

            <div>
              <h4 style={{ fontSize: '0.8rem', fontWeight: 800, marginBottom: '0.5rem', color: 'var(--text-secondary)' }}>
                Active Custom Activities ({activityTypes.length})
              </h4>
              {activityTypes.length === 0 ? (
                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', padding: '0.75rem 0' }}>
                  No custom activities added yet. Built-in types (Lesson, Break, Assembly, Homeroom) remain available.
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                  {activityTypes.map((act) => (
                    <div
                      key={act.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        padding: '0.6rem 0.75rem',
                        borderRadius: '8px',
                        border: '1px solid var(--border-subtle)',
                        background: 'var(--bg-input)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                        <span style={{ fontWeight: 700, fontSize: '0.84rem' }}>{act.name}</span>
                        <span
                          style={{
                            fontSize: '0.68rem',
                            padding: '2px 7px',
                            borderRadius: '4px',
                            fontWeight: 700,
                            background:
                              act.baseSlotType === 'LESSON'
                                ? 'rgba(20, 184, 166, 0.16)'
                                : 'rgba(245, 158, 11, 0.16)',
                            color: act.baseSlotType === 'LESSON' ? '#5EEAD4' : '#FDE68A',
                          }}
                        >
                          {act.baseSlotType === 'LESSON' ? 'Allocatable (Teaching)' : 'Non-Teaching Block'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeactivateActivityType(act)}
                        disabled={activitySaving}
                        className="btn-secondary"
                        style={{ padding: '0.3rem 0.55rem', fontSize: '0.72rem', color: '#FCA5A5' }}
                        title="Deactivate Activity"
                      >
                        Deactivate
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
