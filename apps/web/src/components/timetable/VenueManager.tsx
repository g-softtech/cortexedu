'use client';

import React, { useState } from 'react';
import {
  Building2,
  Plus,
  Trash2,
  Edit2,
  Check,
  X,
  AlertTriangle,
  CheckCircle2,
  MapPin,
  Users,
  Search,
  Filter,
} from 'lucide-react';
import {
  ClassroomVenueItem,
  VenueType,
  VenueStatus,
  VENUE_TYPE_LABELS,
} from './timetable-types';
import { timetableApi } from './timetable-api';

interface VenueManagerProps {
  schoolId: string;
  venues: ClassroomVenueItem[];
  campuses: Array<{ id: string; name: string; code: string }>;
  isAdmin: boolean;
  onRefresh: () => void;
}

export function VenueManager({
  schoolId,
  venues,
  campuses,
  isAdmin,
  onRefresh,
}: VenueManagerProps) {
  const [filterType, setFilterType] = useState<string>('ALL');
  const [filterStatus, setFilterStatus] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingVenue, setEditingVenue] = useState<ClassroomVenueItem | null>(null);

  // Form Fields
  const [formName, setFormName] = useState('');
  const [formCode, setFormCode] = useState('');
  const [formType, setFormType] = useState<VenueType>('CLASSROOM');
  const [formCapacity, setFormCapacity] = useState<string>('40');
  const [formStatus, setFormStatus] = useState<VenueStatus>('AVAILABLE');
  const [formCampusId, setFormCampusId] = useState<string>(campuses[0]?.id || '');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  // Filtered venues
  const filteredVenues = venues.filter((v) => {
    if (filterType !== 'ALL' && v.type !== filterType) return false;
    if (filterStatus !== 'ALL' && v.status !== filterStatus) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const matchName = v.name.toLowerCase().includes(q);
      const matchCode = v.code?.toLowerCase().includes(q);
      if (!matchName && !matchCode) return false;
    }
    return true;
  });

  const handleOpenCreate = () => {
    setEditingVenue(null);
    setFormName('');
    setFormCode('');
    setFormType('CLASSROOM');
    setFormCapacity('40');
    setFormStatus('AVAILABLE');
    setFormCampusId(campuses[0]?.id || '');
    setModalError(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (v: ClassroomVenueItem) => {
    setEditingVenue(v);
    setFormName(v.name);
    setFormCode(v.code || '');
    setFormType(v.type);
    setFormCapacity(v.capacity ? String(v.capacity) : '');
    setFormStatus(v.status);
    setFormCampusId(v.campusId || campuses[0]?.id || '');
    setModalError(null);
    setIsModalOpen(true);
  };

  const handleSaveVenue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) {
      setModalError('Venue name is required.');
      return;
    }

    const capacityNum = formCapacity ? parseInt(formCapacity, 10) : undefined;
    if (capacityNum !== undefined && (isNaN(capacityNum) || capacityNum < 1)) {
      setModalError('Capacity must be a positive integer.');
      return;
    }

    setSubmitting(true);
    setModalError(null);

    try {
      if (editingVenue) {
        await timetableApi.updateVenue(schoolId, editingVenue.id, {
          name: formName.trim(),
          code: formCode.trim() || undefined,
          type: formType,
          capacity: capacityNum,
          status: formStatus,
        });
        setMessage(`Venue "${formName}" updated successfully.`);
      } else {
        const effectiveCampusId = formCampusId || campuses[0]?.id;
        if (!effectiveCampusId) {
          setModalError('A campus is required to create a venue.');
          setSubmitting(false);
          return;
        }
        await timetableApi.createVenue(schoolId, {
          campusId: effectiveCampusId,
          name: formName.trim(),
          code: formCode.trim() || undefined,
          type: formType,
          capacity: capacityNum,
          status: formStatus,
        });
        setMessage(`Venue "${formName}" created successfully.`);
      }

      setIsModalOpen(false);
      onRefresh();
      setTimeout(() => setMessage(null), 3500);
    } catch (err: any) {
      setModalError(err.message || 'Failed to save venue.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteVenue = async (id: string, name: string) => {
    if (!window.confirm(`Are you sure you want to delete venue "${name}"?`)) return;
    setSubmitting(true);
    try {
      await timetableApi.deleteVenue(schoolId, id);
      setMessage(`Venue "${name}" deleted.`);
      onRefresh();
      setTimeout(() => setMessage(null), 3000);
    } catch (err: any) {
      setError(err.message || 'Failed to delete venue.');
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
          <h2 style={{ fontSize: '1.2rem', fontWeight: 800 }}>Classrooms & Venues Directory</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.82rem', marginTop: '2px' }}>
            Manage room capacities, laboratory assignments, assembly halls, and availability status.
          </p>
        </div>

        {isAdmin && (
          <button
            data-testid="add-venue-btn"
            onClick={handleOpenCreate}
            className="btn-primary"
            style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.55rem 1rem' }}
          >
            <Plus size={16} />
            <span>Add Venue</span>
          </button>
        )}
      </div>

      {/* Filter & Search Bar */}
      <div
        className="glass-panel"
        style={{
          padding: '1rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flex: 1, minWidth: '220px' }}>
          <Search size={16} color="var(--text-muted)" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search venue name or code..."
            style={{
              width: '100%',
              background: 'transparent',
              border: 'none',
              color: 'var(--text-primary)',
              fontSize: '0.85rem',
              outline: 'none',
            }}
          />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            style={{
              padding: '0.4rem 0.65rem',
              background: 'var(--bg-input)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '8px',
              color: 'var(--text-primary)',
              fontSize: '0.82rem',
            }}
          >
            <option value="ALL">All Venue Types</option>
            <option value="CLASSROOM">Classrooms</option>
            <option value="LABORATORY">Laboratories</option>
            <option value="WORKSHOP">Workshops</option>
            <option value="SPORTS_FACILITY">Sports Facilities</option>
            <option value="HALL">Halls</option>
            <option value="OTHER">Other</option>
          </select>

          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value)}
            style={{
              padding: '0.4rem 0.65rem',
              background: 'var(--bg-input)',
              border: '1px solid var(--border-subtle)',
              borderRadius: '8px',
              color: 'var(--text-primary)',
              fontSize: '0.82rem',
            }}
          >
            <option value="ALL">All Statuses</option>
            <option value="AVAILABLE">Available</option>
            <option value="MAINTENANCE">Maintenance</option>
            <option value="INACTIVE">Inactive</option>
          </select>
        </div>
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

      {/* Venues Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '1rem' }}>
        {filteredVenues.map((v) => {
          const isAvail = v.status === 'AVAILABLE';
          return (
            <div
              key={v.id}
              className="glass-panel"
              style={{
                padding: '1.25rem',
                borderRadius: '12px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '0.75rem',
              }}
            >
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <h3 style={{ fontWeight: 800, fontSize: '1rem', color: 'var(--text-primary)' }}>
                    {v.name}
                  </h3>
                  <span
                    style={{
                      fontSize: '0.65rem',
                      fontWeight: 700,
                      padding: '2px 7px',
                      borderRadius: '8px',
                      background: isAvail
                        ? 'rgba(16, 185, 129, 0.15)'
                        : 'rgba(239, 68, 68, 0.15)',
                      border: `1px solid ${isAvail ? '#10B981' : '#EF4444'}`,
                      color: isAvail ? '#A7F3D0' : '#FCA5A5',
                    }}
                  >
                    {v.status}
                  </span>
                </div>

                <div style={{ fontSize: '0.75rem', color: 'var(--gold-light)', fontWeight: 600, marginTop: '2px' }}>
                  {VENUE_TYPE_LABELS[v.type] || v.type} {v.code ? `• ${v.code}` : ''}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginTop: '0.75rem', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <Users size={13} color="var(--teal-accent)" />
                    Capacity: <strong>{v.capacity || 'N/A'}</strong>
                  </span>
                  {v.campus && (
                    <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <MapPin size={13} color="var(--gold-glow)" />
                      {v.campus.name}
                    </span>
                  )}
                </div>
              </div>

              {isAdmin && (
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.4rem', borderTop: '1px solid var(--border-subtle)', paddingTop: '0.5rem' }}>
                  <button
                    onClick={() => handleOpenEdit(v)}
                    className="btn-secondary"
                    style={{ padding: '0.35rem 0.65rem', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '3px' }}
                  >
                    <Edit2 size={12} />
                    <span>Edit</span>
                  </button>
                  <button
                    onClick={() => handleDeleteVenue(v.id, v.name)}
                    className="btn-danger"
                    style={{ padding: '0.35rem', borderRadius: '6px' }}
                    title="Delete Venue"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* CREATE / EDIT VENUE MODAL */}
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
          <div className="glass-panel" style={{ width: '100%', maxWidth: '460px', padding: '1.5rem', borderRadius: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h3 style={{ fontSize: '1.15rem', fontWeight: 800 }}>
                {editingVenue ? 'Edit Venue' : 'Create Classroom Venue'}
              </h3>
              <button onClick={() => setIsModalOpen(false)} className="btn-secondary" style={{ padding: '0.35rem' }}>
                <X size={18} />
              </button>
            </div>

            {modalError && (
              <div
                role="alert"
                style={{
                  marginBottom: '1rem',
                  padding: '0.7rem 0.9rem',
                  borderRadius: '10px',
                  background: 'rgba(239, 68, 68, 0.16)',
                  border: '1px solid #EF4444',
                  color: '#FCA5A5',
                  fontSize: '0.82rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                }}
              >
                <AlertTriangle size={15} style={{ flexShrink: 0 }} />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleSaveVenue} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Venue Name *</label>
                <input
                  data-testid="venue-name-input"
                  type="text"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="e.g. Physics Laboratory 1"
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

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Code</label>
                  <input
                    data-testid="venue-code-input"
                    type="text"
                    value={formCode}
                    onChange={(e) => setFormCode(e.target.value)}
                    placeholder="e.g. PLAB-01"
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
                  <label style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Capacity</label>
                  <input
                    data-testid="venue-capacity-input"
                    type="number"
                    min="1"
                    value={formCapacity}
                    onChange={(e) => setFormCapacity(e.target.value)}
                    placeholder="40"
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
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Venue Type</label>
                  <select
                    data-testid="venue-type-select"
                    value={formType}
                    onChange={(e) => setFormType(e.target.value as VenueType)}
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
                    <option value="CLASSROOM">Classroom</option>
                    <option value="LABORATORY">Laboratory</option>
                    <option value="WORKSHOP">Workshop</option>
                    <option value="SPORTS_FACILITY">Sports Facility</option>
                    <option value="HALL">Main Hall</option>
                    <option value="OTHER">Other</option>
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Status</label>
                  <select
                    data-testid="venue-status-select"
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value as VenueStatus)}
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
                    <option value="AVAILABLE">Available</option>
                    <option value="MAINTENANCE">Maintenance</option>
                    <option value="INACTIVE">Inactive</option>
                  </select>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.5rem' }}>
                <button type="button" onClick={() => setIsModalOpen(false)} className="btn-secondary" style={{ padding: '0.5rem 0.85rem' }}>
                  Cancel
                </button>
                <button data-testid="venue-submit-btn" type="submit" disabled={submitting} className="btn-primary" style={{ padding: '0.5rem 1.15rem', fontWeight: 700 }}>
                  {submitting ? 'Saving...' : editingVenue ? 'Update Venue' : 'Create Venue'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
