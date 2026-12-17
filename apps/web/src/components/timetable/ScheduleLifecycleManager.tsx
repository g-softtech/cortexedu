'use client';

import React, { useState } from 'react';
import { ReadOnlyGuard } from '@/components/read-only-guard';
import {
  Calendar,
  Sparkles,
  Lock,
  Unlock,
  Archive,
  Trash2,
  Edit2,
  Plus,
  AlertTriangle,
  CheckCircle2,
  Info,
  Clock,
  Layers,
  Check,
  X,
  Play,
  RotateCcw,
} from 'lucide-react';
import {
  TimetableScheduleItem,
  BellScheduleItem,
  ClassroomVenueItem,
  GenerationSummaryResult,
  TimetableScheduleStatus,
} from './timetable-types';
import { timetableApi } from './timetable-api';
import { apiFetch } from '@/lib/api-client';

interface ScheduleLifecycleManagerProps {
  schoolId: string;
  schedules: TimetableScheduleItem[];
  selectedSchedule: TimetableScheduleItem | null;
  bellSchedules: BellScheduleItem[];
  venues: ClassroomVenueItem[];
  academicYearId: string;
  academicTermId: string;
  campusId?: string;
  isAdmin: boolean;
  onSelectSchedule: (schedule: TimetableScheduleItem) => void;
  onRefresh: () => void;
}

export function ScheduleLifecycleManager({
  schoolId,
  schedules,
  selectedSchedule,
  bellSchedules,
  venues,
  academicYearId,
  academicTermId,
  campusId,
  isAdmin,
  onSelectSchedule,
  onRefresh,
}: ScheduleLifecycleManagerProps) {
  // Modals
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isGenerateModalOpen, setIsGenerateModalOpen] = useState(false);
  const [isPublishModalOpen, setIsPublishModalOpen] = useState(false);
  const [targetSchedule, setTargetSchedule] = useState<TimetableScheduleItem | null>(null);

  // Create Form State
  const [createName, setCreateName] = useState('');
  const [createDescription, setCreateDescription] = useState('');
  const [createBellId, setCreateBellId] = useState(bellSchedules[0]?.id || '');

  // Generate Options State
  const [genDefaultVenueId, setGenDefaultVenueId] = useState(venues[0]?.id || '');
  const [genPreserveExisting, setGenPreserveExisting] = useState(true);
  const [genEnforceCurriculum, setGenEnforceCurriculum] = useState(true);
  const [genResult, setGenResult] = useState<GenerationSummaryResult | null>(null);

  // Publication State
  const [pubChecking, setPubChecking] = useState(false);
  const [pubConflicts, setPubConflicts] = useState<{ hard: number; soft: number } | null>(null);

  // General Loading & Feedback
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Active published schedule for this term (potential predecessor)
  const activePublishedSchedule = schedules.find(
    (s) => s.academicTermId === academicTermId && s.status === 'PUBLISHED'
  );

  // ---------------------------------------------------------------------------
  // CREATE SCHEDULE
  // ---------------------------------------------------------------------------
  const handleCreateSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createName.trim()) {
      setError('Please provide a schedule name.');
      return;
    }
    if (!createBellId) {
      setError('Please select a bell schedule.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const created = await timetableApi.createSchedule(schoolId, {
        academicYearId,
        academicTermId,
        campusId: campusId || undefined,
        bellScheduleId: createBellId,
        name: createName.trim(),
        description: createDescription.trim() || undefined,
      });
      setMessage('Draft timetable schedule created successfully.');
      setIsCreateModalOpen(false);
      setCreateName('');
      setCreateDescription('');
      onRefresh();
      onSelectSchedule(created);
      setTimeout(() => setMessage(null), 3500);
    } catch (err: any) {
      setError(err.message || 'Failed to create timetable schedule.');
    } finally {
      setSubmitting(false);
    }
  };

  // ---------------------------------------------------------------------------
  // AUTOMATED TIMETABLE GENERATION
  // ---------------------------------------------------------------------------
  const handleOpenGenerate = (schedule: TimetableScheduleItem) => {
    setTargetSchedule(schedule);
    setGenResult(null);
    setError(null);
    setIsGenerateModalOpen(true);
  };

  const handleRunGeneration = async () => {
    if (!targetSchedule) return;
    setSubmitting(true);
    setError(null);
    try {
      const result = await timetableApi.generateTimetable(schoolId, targetSchedule.id, {
        preserveExistingEntries: genPreserveExisting,
        defaultVenueId: genDefaultVenueId || undefined,
        enforceCurriculumWorkload: genEnforceCurriculum,
      });
      setGenResult(result);
      setMessage(`Successfully generated ${result.totalPeriodsScheduled} allocations.`);
      onRefresh();
      setTimeout(() => setMessage(null), 4000);
    } catch (err: any) {
      setError(err.message || 'Timetable generation failed.');
    } finally {
      setSubmitting(false);
    }
  };

  // ---------------------------------------------------------------------------
  // PUBLISH SCHEDULE (STORED PROCEDURE sp_publish_timetable_schedule)
  // ---------------------------------------------------------------------------
  const handleOpenPublish = async (schedule: TimetableScheduleItem) => {
    setTargetSchedule(schedule);
    setIsPublishModalOpen(true);
    setPubChecking(true);
    setError(null);

    try {
      const check = await timetableApi.analyzeConflicts(schoolId, schedule.id);
      setPubConflicts({
        hard: check.hardConflictCount,
        soft: check.softConflictCount,
      });
    } catch (err: any) {
      setError(err.message || 'Preflight conflict check failed.');
    } finally {
      setPubChecking(false);
    }
  };

  const handleConfirmPublish = async () => {
    if (!targetSchedule) return;
    setSubmitting(true);
    setError(null);
    try {
      const predecessorId =
        activePublishedSchedule && activePublishedSchedule.id !== targetSchedule.id
          ? activePublishedSchedule.id
          : null;

      const published = await timetableApi.publishSchedule(
        schoolId,
        targetSchedule.id,
        predecessorId
      );
      setMessage(`Schedule "${published.name}" published successfully!`);
      setIsPublishModalOpen(false);
      onRefresh();
      onSelectSchedule(published);
      setTimeout(() => setMessage(null), 4000);
    } catch (err: any) {
      setError(err.message || 'Publication procedure failed.');
    } finally {
      setSubmitting(false);
    }
  };

  // ---------------------------------------------------------------------------
  // ARCHIVE SCHEDULE (STORED PROCEDURE sp_archive_timetable_schedule)
  // ---------------------------------------------------------------------------
  const handleArchiveSchedule = async (schedule: TimetableScheduleItem) => {
    if (
      !window.confirm(
        `Are you sure you want to archive "${schedule.name}"? Active classes will no longer use this schedule.`
      )
    ) {
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      await timetableApi.archiveSchedule(schoolId, schedule.id);
      setMessage(`Schedule "${schedule.name}" archived.`);
      onRefresh();
      setTimeout(() => setMessage(null), 3500);
    } catch (err: any) {
      setError(err.message || 'Failed to archive schedule.');
    } finally {
      setSubmitting(false);
    }
  };

  // ---------------------------------------------------------------------------
  // DELETE SCHEDULE (DRAFT ONLY)
  // ---------------------------------------------------------------------------
  const handleDeleteSchedule = async (schedule: TimetableScheduleItem) => {
    if (
      !window.confirm(
        `Permanently delete DRAFT schedule "${schedule.name}" and all its allocations?`
      )
    ) {
      return;
    }

    setSubmitting(true);
    try {
      await timetableApi.deleteSchedule(schoolId, schedule.id);
      setMessage('Draft schedule deleted.');
      onRefresh();
      setTimeout(() => setMessage(null), 3000);
    } catch (err: any) {
      setError(err.message || 'Failed to delete schedule.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Header & Create Button */}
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
          <h2 style={{ fontSize: '1.2rem', fontWeight: 800 }}>Timetable Master Schedules</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.82rem', marginTop: '2px' }}>
            Manage lifecycle states (DRAFT → PUBLISHED → ARCHIVED), trigger constraint-based generation, and audit publication.
          </p>
        </div>

        {isAdmin && (
          <ReadOnlyGuard>
          <button
            data-testid="create-schedule-btn"
            onClick={() => {
              setError(null);
              setCreateBellId(bellSchedules[0]?.id || '');
              setIsCreateModalOpen(true);
            }}
            className="btn-primary"
            style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.55rem 1rem' }}
          >
            <Plus size={16} />
            <span>Create Draft Schedule</span>
          </button>
          </ReadOnlyGuard>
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

      {/* Schedules List */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(360px, 1fr))', gap: '1rem' }}>
        {schedules.map((schedule) => {
          const isSelected = selectedSchedule?.id === schedule.id;
          const isDraft = schedule.status === 'DRAFT';
          const isPublished = schedule.status === 'PUBLISHED';
          const isArchived = schedule.status === 'ARCHIVED';

          return (
            <div
              key={schedule.id}
              className="glass-panel"
              style={{
                padding: '1.25rem',
                borderRadius: '14px',
                border: isSelected
                  ? '2px solid var(--gold-glow)'
                  : '1px solid var(--border-card)',
                background: isSelected ? 'rgba(15, 39, 68, 0.95)' : 'var(--bg-card)',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '1rem',
                boxShadow: isSelected ? '0 0 15px rgba(245, 158, 11, 0.2)' : 'var(--shadow-card)',
              }}
            >
              {/* Header Info */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                  <h3 style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                    {schedule.name}
                  </h3>
                  <span
                    style={{
                      fontSize: '0.7rem',
                      fontWeight: 800,
                      padding: '2px 8px',
                      borderRadius: '12px',
                      background: isPublished
                        ? 'rgba(16, 185, 129, 0.2)'
                        : isArchived
                          ? 'rgba(148, 163, 184, 0.2)'
                          : 'rgba(245, 158, 11, 0.2)',
                      border: `1px solid ${isPublished ? '#10B981' : isArchived ? '#64748B' : '#F59E0B'
                        }`,
                      color: isPublished ? '#6EE7B7' : isArchived ? '#CBD5E1' : '#FCD34D',
                    }}
                  >
                    {schedule.status}
                  </span>
                </div>

                {schedule.description && (
                  <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.35rem' }}>
                    {schedule.description}
                  </p>
                )}

                {/* Metadata details */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', marginTop: '0.75rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    <Clock size={13} color="var(--gold-glow)" />
                    <span>Bell Schedule: {schedule.bellSchedule?.name || 'Default'}</span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    <Layers size={13} color="var(--teal-accent)" />
                    <span>Allocations: {schedule._count?.timetableEntries ?? 0} entries</span>
                  </div>

                  {isPublished && schedule.publishedAt && (
                    <div style={{ fontSize: '0.72rem', color: '#6EE7B7' }}>
                      Published on {new Date(schedule.publishedAt).toLocaleString()}
                    </div>
                  )}

                  {isArchived && schedule.archivedAt && (
                    <div style={{ fontSize: '0.72rem', color: '#94A3B8' }}>
                      Archived on {new Date(schedule.archivedAt).toLocaleString()}
                    </div>
                  )}
                </div>
              </div>

              {/* Actions Footer */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  paddingTop: '0.75rem',
                  borderTop: '1px solid var(--border-subtle)',
                  flexWrap: 'wrap',
                  gap: '0.5rem',
                }}
              >
                <button
                  onClick={() => onSelectSchedule(schedule)}
                  className={isSelected ? 'btn-secondary' : 'btn-primary'}
                  style={{
                    padding: '0.4rem 0.85rem',
                    fontSize: '0.78rem',
                    fontWeight: 700,
                  }}
                >
                  {isSelected ? 'Active in Grid' : 'Open in Grid'}
                </button>

                {isAdmin && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    {isDraft && (
                      <>
                        <button
                          data-testid="action-generate-btn"
                          onClick={() => handleOpenGenerate(schedule)}
                          className="btn-secondary"
                          style={{
                            padding: '0.4rem 0.65rem',
                            fontSize: '0.75rem',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.3rem',
                            color: '#5EEAD4',
                            border: '1px solid rgba(20, 184, 166, 0.4)',
                          }}
                          title="Generate allocations using 40-period curriculum engine"
                        >
                          <Sparkles size={13} />
                          <span>Generate</span>
                        </button>

                        <button
                          data-testid="action-publish-btn"
                          onClick={() => handleOpenPublish(schedule)}
                          className="btn-primary"
                          style={{
                            padding: '0.4rem 0.65rem',
                            fontSize: '0.75rem',
                            background: 'linear-gradient(135deg, #039771 0%, #026f53 100%)',
                            border: 'none',
                            color: '#FFF',
                          }}
                          title="Validate and publish schedule"
                        >
                          <Lock size={13} />
                          <span>Publish</span>
                        </button>

                        <button
                          onClick={() => handleDeleteSchedule(schedule)}
                          className="btn-danger"
                          style={{ padding: '0.4rem', borderRadius: '6px' }}
                          title="Delete Draft"
                        >
                          <Trash2 size={13} />
                        </button>
                      </>
                    )}

                    {isPublished && (
                      <button
                        data-testid="action-archive-btn"
                        onClick={() => handleArchiveSchedule(schedule)}
                        className="btn-secondary"
                        style={{
                          padding: '0.4rem 0.75rem',
                          fontSize: '0.75rem',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.3rem',
                          color: '#CBD5E1',
                        }}
                        title="Archive this active timetable schedule"
                      >
                        <Archive size={13} />
                        <span>Archive</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* CREATE SCHEDULE MODAL */}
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
          <div className="glass-panel" style={{ width: '100%', maxWidth: '460px', padding: '1.5rem', borderRadius: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h3 style={{ fontSize: '1.15rem', fontWeight: 800 }}>Create Timetable Schedule</h3>
              <button onClick={() => setIsCreateModalOpen(false)} className="btn-secondary" style={{ padding: '0.35rem' }}>
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateSchedule} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Schedule Name *</label>
                <input
                  data-testid="schedule-name-input"
                  type="text"
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  placeholder="e.g. Term 1 Master Schedule (v1)"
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

              <div>
                <label style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Bell Schedule *</label>
                <select
                  data-testid="schedule-bell-select"
                  value={createBellId}
                  onChange={(e) => setCreateBellId(e.target.value)}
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
                >
                  {bellSchedules.map((b) => (
                    <option key={b.id} value={b.id} style={{ background: '#0A192E', color: '#F8FAFC' }}>
                      {b.name} {b.isDefault ? '(Default)' : ''} — {b.slots?.length ?? (b as any).periodSlots?.length ?? 0} Slots
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Description</label>
                <textarea
                  value={createDescription}
                  onChange={(e) => setCreateDescription(e.target.value)}
                  placeholder="Optional notes or revision details..."
                  rows={2}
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

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.5rem' }}>
                <button type="button" onClick={() => setIsCreateModalOpen(false)} className="btn-secondary" style={{ padding: '0.5rem 0.85rem' }}>
                  Cancel
                </button>
                <button data-testid="schedule-submit-btn" type="submit" disabled={submitting} className="btn-primary" style={{ padding: '0.5rem 1.15rem', fontWeight: 700 }}>
                  {submitting ? 'Creating...' : 'Create Draft'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TIMETABLE GENERATION MODAL */}
      {isGenerateModalOpen && targetSchedule && (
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
          <div className="glass-panel" style={{ width: '100%', maxWidth: '520px', padding: '1.5rem', borderRadius: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Sparkles size={20} color="var(--teal-accent)" />
                <h3 style={{ fontSize: '1.15rem', fontWeight: 800 }}>Automated Timetable Generation</h3>
              </div>
              <button onClick={() => setIsGenerateModalOpen(false)} className="btn-secondary" style={{ padding: '0.35rem' }}>
                <X size={18} />
              </button>
            </div>

            <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
              Target: <strong>{targetSchedule.name}</strong>. The generator solves the 40-period curriculum requirement using teacher assignments while enforcing zero hard conflicts.
            </p>

            {genResult ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                <div
                  style={{
                    padding: '0.85rem',
                    borderRadius: '10px',
                    background: 'rgba(16, 185, 129, 0.15)',
                    border: '1px solid #10B981',
                    color: '#A7F3D0',
                    fontSize: '0.85rem',
                  }}
                >
                  <div style={{ fontWeight: 800, marginBottom: '0.25rem' }}>Generation Complete!</div>
                  <div>Scheduled: <strong>{genResult.totalPeriodsScheduled}</strong> periods</div>
                  <div>Required: <strong>{genResult.totalPeriodsRequired}</strong> periods</div>
                  <div>Unallocated: <strong>{genResult.unallocatedPeriods}</strong></div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
                  <button onClick={() => setIsGenerateModalOpen(false)} className="btn-primary" style={{ padding: '0.5rem 1rem' }}>
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Default Venue</label>
                  <select
                    value={genDefaultVenueId}
                    onChange={(e) => setGenDefaultVenueId(e.target.value)}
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
                    {venues.map((v) => (
                      <option key={v.id} value={v.id} style={{ background: '#0A192E', color: '#F8FAFC' }}>
                        {v.name} ({v.type})
                      </option>
                    ))}
                  </select>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.82rem', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={genEnforceCurriculum}
                      onChange={(e) => setGenEnforceCurriculum(e.target.checked)}
                    />
                    <span>Enforce curriculum periods per week (40-period model)</span>
                  </label>

                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.82rem', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={genPreserveExisting}
                      onChange={(e) => setGenPreserveExisting(e.target.checked)}
                    />
                    <span>Preserve existing manual entries (do not overwrite)</span>
                  </label>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.5rem' }}>
                  <button onClick={() => setIsGenerateModalOpen(false)} className="btn-secondary" style={{ padding: '0.5rem 0.85rem' }}>
                    Cancel
                  </button>
                  <button
                    data-testid="run-generator-btn"
                    onClick={handleRunGeneration}
                    disabled={submitting}
                    className="btn-primary"
                    style={{
                      padding: '0.5rem 1.15rem',
                      fontWeight: 700,
                      background: 'linear-gradient(135deg, #039771 0%, #026f53 100%)',
                    }}
                  >
                    {submitting ? 'Generating...' : 'Run Generator'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* PUBLICATION CONFIRMATION MODAL */}
      {isPublishModalOpen && targetSchedule && (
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
          <div className="glass-panel" style={{ width: '100%', maxWidth: '480px', padding: '1.5rem', borderRadius: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Lock size={20} color="#10B981" />
                <h3 style={{ fontSize: '1.15rem', fontWeight: 800 }}>Publish Timetable Schedule</h3>
              </div>
              <button onClick={() => setIsPublishModalOpen(false)} className="btn-secondary" style={{ padding: '0.35rem' }}>
                <X size={18} />
              </button>
            </div>

            {pubChecking ? (
              <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-secondary)' }}>
                <div style={{ marginBottom: '0.5rem' }}>Scanning for blocking conflicts...</div>
              </div>
            ) : pubConflicts && pubConflicts.hard > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div
                  style={{
                    padding: '0.85rem',
                    borderRadius: '10px',
                    background: 'rgba(239, 68, 68, 0.15)',
                    border: '1px solid #EF4444',
                    color: '#FCA5A5',
                    fontSize: '0.85rem',
                  }}
                >
                  <div style={{ fontWeight: 800, marginBottom: '0.25rem' }}>Publication Blocked</div>
                  <div>
                    This schedule contains <strong>{pubConflicts.hard} blocking hard conflicts</strong> (e.g. teacher or venue collisions).
                    You must resolve all hard conflicts in the Conflict Inspector before publishing.
                  </div>
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  <button onClick={() => setIsPublishModalOpen(false)} className="btn-secondary" style={{ padding: '0.5rem 1rem' }}>
                    Close
                  </button>
                </div>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                  Are you ready to publish <strong>"{targetSchedule.name}"</strong>?
                </p>

                {activePublishedSchedule && activePublishedSchedule.id !== targetSchedule.id && (
                  <div
                    style={{
                      padding: '0.75rem',
                      borderRadius: '8px',
                      background: 'rgba(245, 158, 11, 0.15)',
                      border: '1px solid #F59E0B',
                      color: '#FDE68A',
                      fontSize: '0.78rem',
                    }}
                  >
                    <strong>Predecessor Archival:</strong> An active schedule (
                    <strong>{activePublishedSchedule.name}</strong>) is currently published for this term. Publishing this candidate will automatically transition the predecessor to <strong>ARCHIVED</strong>.
                  </div>
                )}

                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  ✓ 0 Hard conflicts detected.<br />
                  ✓ All allocated entries will become immutable.<br />
                  ✓ Public views for classes, teachers, and venues will reflect this schedule immediately.
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.5rem' }}>
                  <button onClick={() => setIsPublishModalOpen(false)} className="btn-secondary" style={{ padding: '0.5rem 0.85rem' }}>
                    Cancel
                  </button>
                  <button
                    data-testid="confirm-publish-btn"
                    onClick={handleConfirmPublish}
                    disabled={submitting}
                    className="btn-primary"
                    style={{
                      padding: '0.5rem 1.15rem',
                      fontWeight: 700,
                      background: 'linear-gradient(135deg, #039771 0%, #026f53 100%)',
                    }}
                  >
                    {submitting ? 'Publishing...' : 'Confirm Publication'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
