'use client';

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth, TenantWorkspace } from '@/context/auth-context';
import { apiFetch } from '@/lib/api-client';
import {
  BookOpen,
  Plus,
  Search,
  Filter,
  ArrowLeft,
  ChevronRight,
  ChevronLeft,
  AlertCircle,
  CheckCircle2,
  Building2,
  Archive,
  RotateCcw,
  Edit2,
  X,
  RefreshCw,
  FolderTree,
  AlertTriangle,
  School,
  LayoutGrid,
  List,
  Layers,
  Sparkles
} from 'lucide-react';

interface DepartmentItem {
  id: string;
  name: string;
  code?: string | null;
  status: 'ACTIVE' | 'ARCHIVED';
}

interface SubjectItem {
  id: string;
  tenantId: string;
  schoolId: string;
  name: string;
  normalizedName: string;
  code: string;
  normalizedCode: string;
  description?: string | null;
  departmentId?: string | null;
  department?: DepartmentItem | null;
  status: 'ACTIVE' | 'ARCHIVED';
  createdAt: string;
  updatedAt: string;
}

function SubjectsContent() {
  const { user, workspaces, isLoading, isAuthenticated } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const querySchoolId = searchParams.get('schoolId');

  // School & Filter states
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>('');
  const [selectedStatus, setSelectedStatus] = useState<string>('ACTIVE'); // default to ACTIVE per specification
  const [selectedDeptFilter, setSelectedDeptFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');

  // View mode switcher: auto, table, cards
  const [viewMode, setViewMode] = useState<'auto' | 'table' | 'cards'>('auto');

  // Data states
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [departments, setDepartments] = useState<DepartmentItem[]>([]);
  const [totalSubjects, setTotalSubjects] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(10);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Stats
  const [activeCount, setActiveCount] = useState(0);
  const [archivedCount, setArchivedCount] = useState(0);

  // Create Modal State
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [createName, setCreateName] = useState('');
  const [createCode, setCreateCode] = useState('');
  const [createDeptId, setCreateDeptId] = useState('');
  const [createDescription, setCreateDescription] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);

  // Edit Modal State
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<SubjectItem | null>(null);
  const [editName, setEditName] = useState('');
  const [editCode, setEditCode] = useState('');
  const [editDeptId, setEditDeptId] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  // Archive / Unarchive Confirmation Modal State
  const [isArchiveModalOpen, setIsArchiveModalOpen] = useState(false);
  const [targetSubject, setTargetSubject] = useState<SubjectItem | null>(null);
  const [archiveActionType, setArchiveActionType] = useState<'ARCHIVE' | 'UNARCHIVE'>('ARCHIVE');
  const [actionError, setActionError] = useState<string | null>(null);

  // Discover available schools for current user
  const availableSchools = React.useMemo(() => {
    const list: { id: string; name: string; code: string }[] = [];
    for (const ws of workspaces) {
      if (ws.type === 'TENANT') {
        const tw = ws as TenantWorkspace;
        for (const s of tw.schools) {
          if (!list.some((item) => item.id === s.schoolId)) {
            list.push({ id: s.schoolId, name: s.schoolName, code: s.schoolCode });
          }
        }
      }
    }
    return list;
  }, [workspaces]);

  // Debounce search
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchQuery), 350);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Sync initial school
  useEffect(() => {
    if (availableSchools.length > 0) {
      if (querySchoolId && availableSchools.some((s) => s.id === querySchoolId)) {
        setSelectedSchoolId(querySchoolId);
      } else if (!selectedSchoolId) {
        setSelectedSchoolId(availableSchools[0].id);
      }
    }
  }, [availableSchools, querySchoolId, selectedSchoolId]);

  // Load departments for the school
  const fetchDepartments = useCallback(async () => {
    if (!selectedSchoolId) return;
    try {
      const res = await apiFetch(`/api/v1/departments?schoolId=${selectedSchoolId}&limit=100`);
      if (res && res.success && res.data) {
        setDepartments(res.data.items || []);
      }
    } catch (err: any) {
      // Soft failure; department dropdown will be empty
    }
  }, [selectedSchoolId]);

  useEffect(() => {
    if (selectedSchoolId) {
      fetchDepartments();
    }
  }, [selectedSchoolId, fetchDepartments]);

  // Load summary stats (active vs archived)
  const fetchSummaryStats = useCallback(async () => {
    if (!selectedSchoolId) return;
    try {
      const [activeRes, archivedRes] = await Promise.all([
        apiFetch(`/api/v1/subjects?schoolId=${selectedSchoolId}&status=ACTIVE&limit=1`),
        apiFetch(`/api/v1/subjects?schoolId=${selectedSchoolId}&status=ARCHIVED&limit=1`),
      ]);
      if (activeRes && activeRes.success && activeRes.data) {
        setActiveCount(activeRes.data.total || 0);
      }
      if (archivedRes && archivedRes.success && archivedRes.data) {
        setArchivedCount(archivedRes.data.total || 0);
      }
    } catch (e) {
      // ignore
    }
  }, [selectedSchoolId]);

  // Main data fetch
  const fetchSubjects = useCallback(async () => {
    if (!selectedSchoolId) return;
    setLoading(true);
    setError(null);

    try {
      const queryParams = new URLSearchParams();
      queryParams.set('schoolId', selectedSchoolId);
      queryParams.set('page', String(page));
      queryParams.set('limit', String(pageSize));

      if (selectedStatus !== 'ALL') {
        queryParams.set('status', selectedStatus);
      } else {
        queryParams.set('status', 'ALL');
      }

      if (selectedDeptFilter !== 'ALL') {
        queryParams.set('departmentId', selectedDeptFilter);
      }

      if (debouncedSearch.trim()) {
        queryParams.set('q', debouncedSearch.trim());
      }

      const res = await apiFetch(`/api/v1/subjects?${queryParams.toString()}`);
      if (res && res.success && res.data) {
        setSubjects(res.data.items || []);
        setTotalSubjects(res.data.total || 0);
        setTotalPages(res.data.totalPages || 1);
      } else {
        throw new Error(res?.message || 'Failed to fetch subjects');
      }
    } catch (err: any) {
      setError(err.message || 'Unable to load subjects');
    } finally {
      setLoading(false);
    }
  }, [selectedSchoolId, selectedStatus, selectedDeptFilter, debouncedSearch, page, pageSize]);

  useEffect(() => {
    if (selectedSchoolId) {
      fetchSubjects();
      fetchSummaryStats();
    }
  }, [selectedSchoolId, fetchSubjects, fetchSummaryStats]);

  // Reset pagination on filter change
  const handleFilterChange = (setter: React.Dispatch<React.SetStateAction<any>>, value: any) => {
    setter(value);
    setPage(1);
  };

  // Create Subject Handler
  const handleCreateSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createName.trim() || !createCode.trim()) {
      setCreateError('Subject name and code are required');
      return;
    }

    setIsSubmitting(true);
    setCreateError(null);

    try {
      const payload: any = {
        name: createName.trim(),
        code: createCode.trim(),
        description: createDescription.trim() || undefined,
      };

      if (createDeptId) {
        payload.departmentId = createDeptId;
      }

      const res = await apiFetch(`/api/v1/subjects?schoolId=${selectedSchoolId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (res && res.success) {
        setMessage(`Subject "${res.data.name}" (${res.data.code}) created successfully.`);
        setIsCreateModalOpen(false);
        setCreateName('');
        setCreateCode('');
        setCreateDeptId('');
        setCreateDescription('');
        fetchSubjects();
        fetchSummaryStats();
      } else {
        throw new Error(res?.message || 'Failed to create subject');
      }
    } catch (err: any) {
      setCreateError(err.message || 'Error creating subject');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Open Edit Modal
  const openEditModal = (subject: SubjectItem) => {
    setEditingSubject(subject);
    setEditName(subject.name);
    setEditCode(subject.code);
    setEditDeptId(subject.departmentId || '');
    setEditDescription(subject.description || '');
    setEditError(null);
    setIsEditModalOpen(true);
  };

  // Update Subject Handler
  const handleUpdateSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSubject) return;

    if (!editName.trim() || !editCode.trim()) {
      setEditError('Subject name and code cannot be empty');
      return;
    }

    setIsSubmitting(true);
    setEditError(null);

    try {
      const payload: any = {
        name: editName.trim(),
        code: editCode.trim(),
        description: editDescription.trim() || null,
        departmentId: editDeptId ? editDeptId : null, // explicit null clears association
      };

      const res = await apiFetch(`/api/v1/subjects/${editingSubject.id}?schoolId=${selectedSchoolId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (res && res.success) {
        setMessage(`Subject "${res.data.name}" updated successfully.`);
        setIsEditModalOpen(false);
        setEditingSubject(null);
        fetchSubjects();
        fetchSummaryStats();
      } else {
        throw new Error(res?.message || 'Failed to update subject');
      }
    } catch (err: any) {
      setEditError(err.message || 'Error updating subject');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Open Archive / Unarchive Modal
  const openActionModal = (subject: SubjectItem, action: 'ARCHIVE' | 'UNARCHIVE') => {
    setTargetSubject(subject);
    setArchiveActionType(action);
    setActionError(null);
    setIsArchiveModalOpen(true);
  };

  // Execute Archive / Unarchive
  const handleExecuteAction = async () => {
    if (!targetSubject) return;
    setIsSubmitting(true);
    setActionError(null);

    const endpoint = archiveActionType === 'ARCHIVE' ? 'archive' : 'unarchive';

    try {
      const res = await apiFetch(`/api/v1/subjects/${targetSubject.id}/${endpoint}?schoolId=${selectedSchoolId}`, {
        method: 'POST',
      });

      if (res && res.success) {
        setMessage(
          `Subject "${targetSubject.name}" ${
            archiveActionType === 'ARCHIVE' ? 'archived' : 're-activated'
          } successfully.`
        );
        setIsArchiveModalOpen(false);
        setTargetSubject(null);
        fetchSubjects();
        fetchSummaryStats();
      } else {
        throw new Error(res?.message || `Failed to ${endpoint} subject`);
      }
    } catch (err: any) {
      setActionError(err.message || `Error during ${endpoint} action`);
    } finally {
      setIsSubmitting(false);
    }
  };

  useEffect(() => {
    if (!isLoading && (!isAuthenticated || !user)) {
      router.push('/login');
    }
  }, [isLoading, isAuthenticated, user, router]);

  if (!isAuthenticated || !user || isLoading) {
    return null;
  }

  return (
    <main className="subject-catalog-page" data-view-mode={viewMode}>
      {/* Stationary Page Controls */}
      <div className="subject-catalog-controls">
        {/* Top Header & Breadcrumbs */}
        <header
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderBottom: '1px solid var(--border-subtle)',
            paddingBottom: '0.75rem',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <button
              onClick={() => router.push('/dashboard')}
              className="btn-secondary"
              style={{ padding: '0.5rem 0.75rem', display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.85rem' }}
            >
              <ArrowLeft size={16} />
              <span>Dashboard</span>
            </button>
            <div
              style={{
                width: '42px',
                height: '42px',
                borderRadius: '12px',
                background: 'linear-gradient(135deg, rgba(217, 119, 6, 0.25) 0%, rgba(13, 148, 136, 0.25) 100%)',
                border: '1px solid rgba(245, 158, 11, 0.35)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <BookOpen size={22} color="#F59E0B" />
            </div>
            <div>
              <h1 style={{ fontSize: '1.45rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                Subject <span className="gold-gradient-text">Curriculum Catalog</span>
              </h1>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
                Course offerings, normalized uniqueness, and departmental associations (Step 5D.1)
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <button
              id="new-subject-btn"
              onClick={() => {
                setCreateError(null);
                setIsCreateModalOpen(true);
              }}
              className="btn-primary"
              style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.65rem 1.25rem' }}
            >
              <Plus size={18} />
              <span>Add New Subject</span>
            </button>
          </div>
        </header>

        {/* Navigation Breadcrumb / Context Bar */}
        <div style={{ display: 'flex', gap: '0.5rem', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.5rem', flexWrap: 'wrap' }}>
          <button
            style={{
              padding: '0.55rem 1.15rem',
              borderRadius: '8px',
              fontSize: '0.88rem',
              fontWeight: 700,
              background: 'rgba(245, 158, 11, 0.15)',
              color: 'var(--gold-glow)',
              border: '1px solid rgba(245, 158, 11, 0.35)',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <BookOpen size={16} />
            <span>Subject Catalog</span>
          </button>
          <button
            onClick={() => router.push(`/dashboard/departments?schoolId=${selectedSchoolId}`)}
            className="btn-secondary"
            style={{ padding: '0.55rem 1.15rem', fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}
          >
            <FolderTree size={16} />
            <span>Departments</span>
          </button>
          <button
            onClick={() => router.push('/dashboard/academics')}
            className="btn-secondary"
            style={{ padding: '0.55rem 1.15rem', fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}
          >
            <School size={16} />
            <span>Academics Core</span>
          </button>
        </div>

        {/* School-Wide Catalogue Scope Banner */}
        <div
          style={{
            background: 'rgba(59, 130, 246, 0.1)',
            border: '1px solid rgba(59, 130, 246, 0.3)',
            borderRadius: '10px',
            padding: '0.85rem 1.25rem',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '0.75rem',
            fontSize: '0.85rem',
            color: '#BFDBFE',
          }}
        >
          <Building2 size={20} color="#60A5FA" style={{ flexShrink: 0, marginTop: '2px' }} />
          <div>
            <span style={{ fontWeight: 700, color: '#93C5FD', display: 'block', marginBottom: '2px' }}>
              School-Wide Academic Catalogue (Universal Curriculum Entity)
            </span>
            <span>
              Subjects defined here form the master academic catalogue shared across all campuses of this school. Once added to this catalogue, a subject is deployed to specific campuses, cohorts, and arms through{' '}
              <Link href={`/dashboard/class-curriculum?schoolId=${selectedSchoolId}`} style={{ color: '#FDE68A', textDecoration: 'underline', fontWeight: 600 }}>
                Class Curriculum Offerings
              </Link>
              , where campus stationing, periods per week, and teacher assignments are established.
            </span>
          </div>
        </div>

        {/* Global Feedback Notifications */}
        {message && (
          <div
            style={{
              background: 'rgba(16, 185, 129, 0.15)',
              border: '1px solid #10B981',
              color: '#6EE7B7',
              padding: '0.65rem 1rem',
              borderRadius: '8px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: '0.88rem',
              fontWeight: 600,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <CheckCircle2 size={18} />
              <span>{message}</span>
            </div>
            <button onClick={() => setMessage(null)} style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer' }}>
              <X size={16} />
            </button>
          </div>
        )}

        {error && (
          <div
            style={{
              background: 'var(--danger-bg)',
              border: '1px solid var(--danger)',
              color: '#F87171',
              padding: '0.65rem 1rem',
              borderRadius: '8px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: '0.88rem',
              fontWeight: 600,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <AlertCircle size={18} />
              <span>{error}</span>
            </div>
            <button onClick={() => setError(null)} style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer' }}>
              <X size={16} />
            </button>
          </div>
        )}

        {/* Quick Stats Summary Bar */}
        <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
          <div
            style={{
              padding: '0.45rem 0.9rem',
              borderRadius: '8px',
              background: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
              fontSize: '0.82rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <span style={{ color: 'var(--text-secondary)' }}>Total Subjects:</span>
            <strong style={{ color: 'var(--gold-primary)', fontWeight: 800 }}>{activeCount + archivedCount}</strong>
          </div>
          <div
            style={{
              padding: '0.45rem 0.9rem',
              borderRadius: '8px',
              background: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
              fontSize: '0.82rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <span style={{ color: 'var(--text-secondary)' }}>Active Curriculum:</span>
            <strong style={{ color: '#10B981', fontWeight: 800 }}>{activeCount}</strong>
          </div>
          <div
            style={{
              padding: '0.45rem 0.9rem',
              borderRadius: '8px',
              background: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
              fontSize: '0.82rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <span style={{ color: 'var(--text-secondary)' }}>Archived (Inactive):</span>
            <strong style={{ color: '#F59E0B', fontWeight: 800 }}>{archivedCount}</strong>
          </div>
        </div>

        {/* Filter Controls Row */}
        <div
          className="glass-panel"
          style={{
            padding: '0.75rem 1rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', flex: 1 }}>
            {/* School Selector */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <School size={16} color="var(--gold-primary)" />
              <select
                id="subject-school-select"
                value={selectedSchoolId}
                onChange={(e) => handleFilterChange(setSelectedSchoolId, e.target.value)}
                className="input-field"
                style={{ padding: '0.45rem 0.75rem', fontSize: '0.85rem', minWidth: '180px' }}
              >
                {availableSchools.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </div>

            {/* Status Filter Segmented Buttons */}
            <div style={{ display: 'flex', borderRadius: '8px', border: '1px solid var(--border-subtle)', overflow: 'hidden' }}>
              {['ACTIVE', 'ARCHIVED', 'ALL'].map((st) => (
                <button
                  key={st}
                  id={`filter-status-${st.toLowerCase()}`}
                  onClick={() => handleFilterChange(setSelectedStatus, st)}
                  style={{
                    padding: '0.45rem 0.85rem',
                    fontSize: '0.82rem',
                    fontWeight: selectedStatus === st ? 700 : 500,
                    background: selectedStatus === st ? 'var(--gold-primary)' : 'var(--bg-card)',
                    color: selectedStatus === st ? '#000000' : 'var(--text-secondary)',
                    border: 'none',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                  }}
                >
                  {st === 'ALL' ? 'All Status' : st === 'ACTIVE' ? 'Active' : 'Archived'}
                </button>
              ))}
            </div>

            {/* Department Filter */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <FolderTree size={16} color="var(--teal-primary)" />
              <select
                id="subject-department-filter"
                value={selectedDeptFilter}
                onChange={(e) => handleFilterChange(setSelectedDeptFilter, e.target.value)}
                className="input-field"
                style={{ padding: '0.45rem 0.75rem', fontSize: '0.85rem', minWidth: '170px' }}
              >
                <option value="ALL">All Departments</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} {d.status === 'ARCHIVED' ? '(Archived)' : ''}
                  </option>
                ))}
              </select>
            </div>

            {/* Search Input */}
            <div style={{ position: 'relative', flex: 1, minWidth: '200px' }}>
              <Search
                size={16}
                color="var(--text-secondary)"
                style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)' }}
              />
              <input
                id="subject-search-input"
                type="text"
                placeholder="Search subject by name, code, or description..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                className="input-field"
                style={{ paddingLeft: '2.2rem', paddingRight: '2rem', width: '100%', fontSize: '0.85rem' }}
              />
              {searchQuery && (
                <button
                  onClick={() => {
                    setSearchQuery('');
                    setPage(1);
                  }}
                  style={{
                    position: 'absolute',
                    right: '10px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    color: 'var(--text-secondary)',
                    cursor: 'pointer',
                  }}
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Independently Scrolling Data Section */}
      <section className="subject-catalog-data-section">
        {/* Data Toolbar: Result Count & Responsive View Switcher */}
        <div className="staff-data-toolbar">
          <div style={{ color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
            Showing{' '}
            <strong style={{ color: 'var(--text-primary)' }}>
              {totalSubjects === 0 ? 0 : (page - 1) * pageSize + 1}–
              {Math.min(page * pageSize, totalSubjects)}
            </strong>{' '}
            of <strong style={{ color: 'var(--text-primary)' }}>{totalSubjects}</strong> subjects
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {/* View Mode Switcher */}
            <div style={{ display: 'flex', borderRadius: '6px', border: '1px solid var(--border-subtle)', overflow: 'hidden' }}>
              <button
                id="view-mode-auto"
                onClick={() => setViewMode('auto')}
                title="Automatic Responsive Layout"
                style={{
                  padding: '4px 8px',
                  background: viewMode === 'auto' ? 'rgba(245, 158, 11, 0.2)' : 'transparent',
                  color: viewMode === 'auto' ? 'var(--gold-glow)' : 'var(--text-secondary)',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '0.78rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                <Layers size={13} />
                <span>Auto</span>
              </button>
              <button
                id="view-mode-table"
                onClick={() => setViewMode('table')}
                title="Force Table View"
                style={{
                  padding: '4px 8px',
                  background: viewMode === 'table' ? 'rgba(245, 158, 11, 0.2)' : 'transparent',
                  color: viewMode === 'table' ? 'var(--gold-glow)' : 'var(--text-secondary)',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '0.78rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                <List size={13} />
                <span>Table</span>
              </button>
              <button
                id="view-mode-cards"
                onClick={() => setViewMode('cards')}
                title="Force Mobile Cards View"
                style={{
                  padding: '4px 8px',
                  background: viewMode === 'cards' ? 'rgba(245, 158, 11, 0.2)' : 'transparent',
                  color: viewMode === 'cards' ? 'var(--gold-glow)' : 'var(--text-secondary)',
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: '0.78rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                <LayoutGrid size={13} />
                <span>Cards</span>
              </button>
            </div>

            <button
              onClick={() => {
                fetchSubjects();
                fetchSummaryStats();
              }}
              className="btn-secondary"
              style={{ padding: '4px 8px', fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: '4px' }}
              title="Refresh subjects list"
            >
              <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Desktop Table Viewport */}
        <div className="desktop-table-container">
          {loading && subjects.length === 0 ? (
            <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
              <RefreshCw size={32} className="animate-spin" style={{ margin: '0 auto 1rem', color: 'var(--gold-primary)' }} />
              <p>Loading subject catalog...</p>
            </div>
          ) : subjects.length === 0 ? (
            <div style={{ padding: '4rem 1.5rem', textAlign: 'center' }}>
              <BookOpen size={48} style={{ margin: '0 auto 1rem', color: 'var(--text-muted)', opacity: 0.5 }} />
              <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '0.5rem' }}>No Subjects Found</h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', maxWidth: '420px', margin: '0 auto 1.5rem' }}>
                {searchQuery || selectedDeptFilter !== 'ALL' || selectedStatus !== 'ACTIVE'
                  ? 'No subjects match your current filter and search criteria.'
                  : 'Get started by creating your first curriculum subject offering for this school.'}
              </p>
              <button
                onClick={() => {
                  setCreateError(null);
                  setIsCreateModalOpen(true);
                }}
                className="btn-primary"
                style={{ padding: '0.65rem 1.25rem', display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}
              >
                <Plus size={16} />
                <span>Add First Subject</span>
              </button>
            </div>
          ) : (
            <table className="subject-table">
              <thead>
                <tr>
                  <th style={{ width: '28%' }}>SUBJECT NAME</th>
                  <th style={{ width: '15%' }}>CODE</th>
                  <th style={{ width: '27%' }}>DEPARTMENT</th>
                  <th style={{ width: '14%' }}>STATUS</th>
                  <th style={{ width: '16%', textAlign: 'right' }}>ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                {subjects.map((sub) => {
                  const isDeptArchived = sub.department?.status === 'ARCHIVED';

                  return (
                    <tr key={sub.id} className="subject-table-row">
                      {/* Name & Description */}
                      <td>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                          <span style={{ fontWeight: 700, color: 'var(--text-primary)', fontSize: '0.92rem' }}>
                            {sub.name}
                          </span>
                          {sub.description && (
                            <span style={{ color: 'var(--text-secondary)', fontSize: '0.78rem', lineClamp: 1, overflow: 'hidden' }}>
                              {sub.description}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Code */}
                      <td>
                        <span
                          style={{
                            fontFamily: 'monospace',
                            fontWeight: 700,
                            padding: '3px 8px',
                            borderRadius: '6px',
                            background: 'rgba(255, 255, 255, 0.05)',
                            border: '1px solid var(--border-subtle)',
                            color: 'var(--gold-glow)',
                            fontSize: '0.85rem',
                          }}
                        >
                          {sub.code}
                        </span>
                      </td>

                      {/* Department with Archived Indicator */}
                      <td>
                        {sub.department ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                            <FolderTree size={15} color={isDeptArchived ? '#F59E0B' : 'var(--teal-primary)'} />
                            <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>{sub.department.name}</span>
                            {isDeptArchived && (
                              <span
                                style={{
                                  fontSize: '0.68rem',
                                  padding: '2px 6px',
                                  borderRadius: '4px',
                                  background: 'rgba(245, 158, 11, 0.15)',
                                  color: '#FDE68A',
                                  border: '1px solid rgba(245, 158, 11, 0.35)',
                                  fontWeight: 700,
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '3px',
                                }}
                                title="This subject belongs to an archived department"
                              >
                                <AlertTriangle size={10} />
                                <span>[Archived]</span>
                              </span>
                            )}
                          </div>
                        ) : (
                          <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem', fontStyle: 'italic' }}>
                            Unassigned
                          </span>
                        )}
                      </td>

                      {/* Status */}
                      <td>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '3px 9px',
                            borderRadius: '12px',
                            fontSize: '0.78rem',
                            fontWeight: 700,
                            background: sub.status === 'ACTIVE' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(245, 158, 11, 0.15)',
                            color: sub.status === 'ACTIVE' ? '#6EE7B7' : '#FDE68A',
                            border: `1px solid ${sub.status === 'ACTIVE' ? '#10B981' : '#F59E0B'}`,
                          }}
                        >
                          {sub.status === 'ACTIVE' ? <CheckCircle2 size={12} /> : <Archive size={12} />}
                          <span>{sub.status}</span>
                        </span>
                      </td>

                      {/* Actions */}
                      <td style={{ textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                          <button
                            id={`edit-subject-btn-${sub.id}`}
                            onClick={() => openEditModal(sub)}
                            className="btn-secondary"
                            style={{ padding: '0.4rem 0.65rem', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}
                            title="Edit Subject"
                          >
                            <Edit2 size={14} />
                            <span>Edit</span>
                          </button>

                          {sub.status === 'ACTIVE' ? (
                            <button
                              id={`archive-subject-btn-${sub.id}`}
                              onClick={() => openActionModal(sub, 'ARCHIVE')}
                              className="btn-secondary"
                              style={{
                                padding: '0.4rem 0.65rem',
                                fontSize: '0.8rem',
                                color: '#FDE68A',
                                borderColor: 'rgba(245, 158, 11, 0.4)',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.3rem',
                              }}
                              title="Archive Subject"
                            >
                              <Archive size={14} />
                              <span>Archive</span>
                            </button>
                          ) : (
                            <button
                              id={`unarchive-subject-btn-${sub.id}`}
                              onClick={() => openActionModal(sub, 'UNARCHIVE')}
                              className="btn-secondary"
                              style={{
                                padding: '0.4rem 0.65rem',
                                fontSize: '0.8rem',
                                color: '#6EE7B7',
                                borderColor: 'rgba(16, 185, 129, 0.4)',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.3rem',
                              }}
                              title="Reactivate Subject"
                            >
                              <RotateCcw size={14} />
                              <span>Reactivate</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Mobile Cards Viewport */}
        <div className="mobile-cards-container">
          {loading && subjects.length === 0 ? (
            <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
              <RefreshCw size={28} className="animate-spin" style={{ margin: '0 auto 0.5rem', color: 'var(--gold-primary)' }} />
              <p>Loading subjects...</p>
            </div>
          ) : subjects.length === 0 ? (
            <div style={{ padding: '2rem 1rem', textAlign: 'center' }}>
              <BookOpen size={40} style={{ margin: '0 auto 0.75rem', color: 'var(--text-muted)', opacity: 0.5 }} />
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>No subjects found for this selection.</p>
            </div>
          ) : (
            subjects.map((sub) => {
              const isDeptArchived = sub.department?.status === 'ARCHIVED';

              return (
                <div key={sub.id} className="mobile-record-card">
                  <div className="mobile-card-header">
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                      <span style={{ fontWeight: 800, fontSize: '1rem', color: 'var(--text-primary)' }}>{sub.name}</span>
                      <span
                        style={{
                          fontFamily: 'monospace',
                          fontWeight: 700,
                          fontSize: '0.8rem',
                          color: 'var(--gold-glow)',
                        }}
                      >
                        Code: {sub.code}
                      </span>
                    </div>

                    <span
                      style={{
                        padding: '2px 8px',
                        borderRadius: '10px',
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        background: sub.status === 'ACTIVE' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(245, 158, 11, 0.15)',
                        color: sub.status === 'ACTIVE' ? '#6EE7B7' : '#FDE68A',
                        border: `1px solid ${sub.status === 'ACTIVE' ? '#10B981' : '#F59E0B'}`,
                        alignSelf: 'flex-start',
                      }}
                    >
                      {sub.status}
                    </span>
                  </div>

                  <div className="mobile-card-grid">
                    <div>
                      <span style={{ color: 'var(--text-secondary)', display: 'block', fontSize: '0.72rem' }}>Department:</span>
                      {sub.department ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap', marginTop: '2px' }}>
                          <span style={{ fontWeight: 600 }}>{sub.department.name}</span>
                          {isDeptArchived && (
                            <span
                              style={{
                                fontSize: '0.65rem',
                                padding: '1px 4px',
                                borderRadius: '4px',
                                background: 'rgba(245, 158, 11, 0.2)',
                                color: '#FDE68A',
                                border: '1px solid rgba(245, 158, 11, 0.4)',
                              }}
                            >
                              [Archived]
                            </span>
                          )}
                        </div>
                      ) : (
                        <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>Unassigned</span>
                      )}
                    </div>

                    <div>
                      <span style={{ color: 'var(--text-secondary)', display: 'block', fontSize: '0.72rem' }}>Description:</span>
                      <span style={{ fontSize: '0.8rem', color: sub.description ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                        {sub.description || 'None provided'}
                      </span>
                    </div>
                  </div>

                  <div className="mobile-card-actions" style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
                    <button
                      onClick={() => openEditModal(sub)}
                      className="btn-secondary"
                      style={{ flex: 1, padding: '0.55rem', fontSize: '0.85rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem' }}
                    >
                      <Edit2 size={14} />
                      <span>Edit</span>
                    </button>

                    {sub.status === 'ACTIVE' ? (
                      <button
                        onClick={() => openActionModal(sub, 'ARCHIVE')}
                        className="btn-secondary"
                        style={{
                          flex: 1,
                          padding: '0.55rem',
                          fontSize: '0.85rem',
                          color: '#FDE68A',
                          borderColor: 'rgba(245, 158, 11, 0.4)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '0.4rem',
                        }}
                      >
                        <Archive size={14} />
                        <span>Archive</span>
                      </button>
                    ) : (
                      <button
                        onClick={() => openActionModal(sub, 'UNARCHIVE')}
                        className="btn-secondary"
                        style={{
                          flex: 1,
                          padding: '0.55rem',
                          fontSize: '0.85rem',
                          color: '#6EE7B7',
                          borderColor: 'rgba(16, 185, 129, 0.4)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '0.4rem',
                        }}
                      >
                        <RotateCcw size={14} />
                        <span>Reactivate</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Stationary Pagination Controls */}
        <div className="subject-pagination-bar">
          <div style={{ color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
            Page <strong style={{ color: 'var(--text-primary)' }}>{page}</strong> of{' '}
            <strong style={{ color: 'var(--text-primary)' }}>{totalPages}</strong>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              className="input-field"
              style={{ padding: '0.35rem 0.6rem', fontSize: '0.8rem' }}
            >
              <option value="10">10 / page</option>
              <option value="25">25 / page</option>
              <option value="50">50 / page</option>
            </select>

            <button
              id="pagination-prev"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="btn-secondary"
              style={{ padding: '0.35rem 0.75rem', opacity: page <= 1 ? 0.5 : 1, display: 'flex', alignItems: 'center', gap: '4px' }}
            >
              <ChevronLeft size={16} />
              <span>Prev</span>
            </button>

            <button
              id="pagination-next"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              className="btn-secondary"
              style={{ padding: '0.35rem 0.75rem', opacity: page >= totalPages ? 0.5 : 1, display: 'flex', alignItems: 'center', gap: '4px' }}
            >
              <span>Next</span>
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </section>

      {/* CREATE SUBJECT MODAL */}
      {isCreateModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.75)',
            backdropFilter: 'blur(5px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
            zIndex: 100,
          }}
        >
          <div
            className="glass-panel"
            style={{
              width: '100%',
              maxWidth: '520px',
              padding: '1.75rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '1.25rem',
              background: 'var(--bg-card)',
              border: '1px solid var(--border-card)',
              boxShadow: 'var(--shadow-lg)',
              borderRadius: '16px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <BookOpen size={20} color="var(--gold-primary)" />
                <h3 style={{ fontSize: '1.2rem', fontWeight: 800 }}>Add New Subject</h3>
              </div>
              <button
                onClick={() => setIsCreateModalOpen(false)}
                style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}
              >
                <X size={20} />
              </button>
            </div>

            {createError && (
              <div
                style={{
                  background: 'var(--danger-bg)',
                  border: '1px solid var(--danger)',
                  color: '#F87171',
                  padding: '0.65rem 0.85rem',
                  borderRadius: '8px',
                  fontSize: '0.85rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                }}
              >
                <AlertCircle size={16} />
                <span>{createError}</span>
              </div>
            )}

            <div style={{
              background: 'rgba(59, 130, 246, 0.12)',
              border: '1px solid rgba(59, 130, 246, 0.25)',
              borderRadius: '8px',
              padding: '0.65rem 0.85rem',
              fontSize: '0.78rem',
              color: '#93C5FD',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}>
              <Building2 size={16} color="#60A5FA" style={{ flexShrink: 0 }} />
              <span>
                Subjects are catalogue entries shared school-wide across all campuses. Once saved, this subject can be scheduled at any campus via Class Curriculum Offerings.
              </span>
            </div>

            <form onSubmit={handleCreateSubject} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, marginBottom: '0.35rem', color: 'var(--text-secondary)' }}>
                  SUBJECT NAME <span style={{ color: 'var(--gold-primary)' }}>*</span>
                </label>
                <input
                  id="create-subject-name"
                  type="text"
                  placeholder="e.g. Further Mathematics, Biology, English Language"
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  className="input-field"
                  required
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, marginBottom: '0.35rem', color: 'var(--text-secondary)' }}>
                  SUBJECT CODE <span style={{ color: 'var(--gold-primary)' }}>*</span>
                </label>
                <input
                  id="create-subject-code"
                  type="text"
                  placeholder="e.g. MTH-201, BIO-101, ENG"
                  value={createCode}
                  onChange={(e) => setCreateCode(e.target.value)}
                  className="input-field"
                  required
                />
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px', display: 'block' }}>
                  Will be automatically converted to canonical uppercase without whitespace.
                </span>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, marginBottom: '0.35rem', color: 'var(--text-secondary)' }}>
                  DEPARTMENT (OPTIONAL)
                </label>
                <select
                  id="create-subject-department"
                  value={createDeptId}
                  onChange={(e) => setCreateDeptId(e.target.value)}
                  className="input-field"
                >
                  <option value="">-- No Department (Unassigned) --</option>
                  {departments
                    .filter((d) => d.status === 'ACTIVE')
                    .map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} {d.code ? `(${d.code})` : ''}
                      </option>
                    ))}
                </select>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px', display: 'block' }}>
                  Only active departments can be assigned to new subjects.
                </span>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, marginBottom: '0.35rem', color: 'var(--text-secondary)' }}>
                  DESCRIPTION (OPTIONAL)
                </label>
                <textarea
                  id="create-subject-description"
                  placeholder="Course scope, grade level expectations, or syllabus notes..."
                  value={createDescription}
                  onChange={(e) => setCreateDescription(e.target.value)}
                  className="input-field"
                  rows={3}
                  style={{ resize: 'vertical' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="btn-secondary"
                  disabled={isSubmitting}
                >
                  Cancel
                </button>
                <button
                  id="submit-create-subject-btn"
                  type="submit"
                  className="btn-primary"
                  disabled={isSubmitting}
                  style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}
                >
                  {isSubmitting && <RefreshCw size={14} className="animate-spin" />}
                  <span>Save Subject</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT SUBJECT MODAL */}
      {isEditModalOpen && editingSubject && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.75)',
            backdropFilter: 'blur(5px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
            zIndex: 100,
          }}
        >
          <div
            className="glass-panel"
            style={{
              width: '100%',
              maxWidth: '520px',
              padding: '1.75rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '1.25rem',
              background: 'var(--bg-card)',
              border: '1px solid var(--border-card)',
              boxShadow: 'var(--shadow-lg)',
              borderRadius: '16px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <Edit2 size={20} color="var(--gold-primary)" />
                <h3 style={{ fontSize: '1.2rem', fontWeight: 800 }}>Edit Subject</h3>
              </div>
              <button
                onClick={() => {
                  setIsEditModalOpen(false);
                  setEditingSubject(null);
                }}
                style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}
              >
                <X size={20} />
              </button>
            </div>

            {editError && (
              <div
                style={{
                  background: 'var(--danger-bg)',
                  border: '1px solid var(--danger)',
                  color: '#F87171',
                  padding: '0.65rem 0.85rem',
                  borderRadius: '8px',
                  fontSize: '0.85rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                }}
              >
                <AlertCircle size={16} />
                <span>{editError}</span>
              </div>
            )}

            <form onSubmit={handleUpdateSubject} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, marginBottom: '0.35rem', color: 'var(--text-secondary)' }}>
                  SUBJECT NAME <span style={{ color: 'var(--gold-primary)' }}>*</span>
                </label>
                <input
                  id="edit-subject-name"
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="input-field"
                  required
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, marginBottom: '0.35rem', color: 'var(--text-secondary)' }}>
                  SUBJECT CODE <span style={{ color: 'var(--gold-primary)' }}>*</span>
                </label>
                <input
                  id="edit-subject-code"
                  type="text"
                  value={editCode}
                  onChange={(e) => setEditCode(e.target.value)}
                  className="input-field"
                  required
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, marginBottom: '0.35rem', color: 'var(--text-secondary)' }}>
                  DEPARTMENT ASSOCIATION
                </label>
                <select
                  id="edit-subject-department"
                  value={editDeptId}
                  onChange={(e) => setEditDeptId(e.target.value)}
                  className="input-field"
                >
                  <option value="">-- No Department (Clear Association) --</option>
                  {/* Keep currently assigned department even if archived so user doesn't lose context */}
                  {editingSubject.department && editingSubject.department.status === 'ARCHIVED' && (
                    <option value={editingSubject.department.id}>
                      {editingSubject.department.name} [Archived - Current Assignment]
                    </option>
                  )}
                  {departments
                    .filter((d) => d.status === 'ACTIVE' || d.id === editingSubject.departmentId)
                    .map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} {d.status === 'ARCHIVED' ? '[Archived]' : d.code ? `(${d.code})` : ''}
                      </option>
                    ))}
                </select>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px', display: 'block' }}>
                  Selecting "-- No Department --" will clear the association.
                </span>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 700, marginBottom: '0.35rem', color: 'var(--text-secondary)' }}>
                  DESCRIPTION
                </label>
                <textarea
                  id="edit-subject-description"
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  className="input-field"
                  rows={3}
                  style={{ resize: 'vertical' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => {
                    setIsEditModalOpen(false);
                    setEditingSubject(null);
                  }}
                  className="btn-secondary"
                  disabled={isSubmitting}
                >
                  Cancel
                </button>
                <button
                  id="submit-edit-subject-btn"
                  type="submit"
                  className="btn-primary"
                  disabled={isSubmitting}
                  style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}
                >
                  {isSubmitting && <RefreshCw size={14} className="animate-spin" />}
                  <span>Save Changes</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ARCHIVE / UNARCHIVE CONFIRMATION MODAL */}
      {isArchiveModalOpen && targetSubject && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.75)',
            backdropFilter: 'blur(5px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
            zIndex: 100,
          }}
        >
          <div
            className="glass-panel"
            style={{
              width: '100%',
              maxWidth: '460px',
              padding: '1.75rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '1.25rem',
              background: 'var(--bg-card)',
              border: '1px solid var(--border-card)',
              boxShadow: 'var(--shadow-lg)',
              borderRadius: '16px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
              {archiveActionType === 'ARCHIVE' ? (
                <Archive size={22} color="#F59E0B" />
              ) : (
                <RotateCcw size={22} color="#10B981" />
              )}
              <h3 style={{ fontSize: '1.2rem', fontWeight: 800 }}>
                {archiveActionType === 'ARCHIVE' ? 'Archive Subject' : 'Reactivate Subject'}
              </h3>
            </div>

            {actionError && (
              <div
                style={{
                  background: 'var(--danger-bg)',
                  border: '1px solid var(--danger)',
                  color: '#F87171',
                  padding: '0.65rem 0.85rem',
                  borderRadius: '8px',
                  fontSize: '0.85rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                }}
              >
                <AlertCircle size={16} />
                <span>{actionError}</span>
              </div>
            )}

            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', lineHeight: 1.5 }}>
              {archiveActionType === 'ARCHIVE' ? (
                <>
                  Are you sure you want to archive <strong>{targetSubject.name}</strong> ({targetSubject.code})? It will be hidden from new curriculum assignments and active timetable schedules, but historical academic records will be safely preserved.
                </>
              ) : (
                <>
                  Are you sure you want to reactivate <strong>{targetSubject.name}</strong> ({targetSubject.code})? It will immediately become available for active curriculum assignment and timetable scheduling.
                </>
              )}
            </p>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
              <button
                type="button"
                onClick={() => {
                  setIsArchiveModalOpen(false);
                  setTargetSubject(null);
                }}
                className="btn-secondary"
                disabled={isSubmitting}
              >
                Cancel
              </button>
              <button
                id="confirm-action-subject-btn"
                onClick={handleExecuteAction}
                className="btn-primary"
                disabled={isSubmitting}
                style={{
                  background: archiveActionType === 'ARCHIVE' ? '#F59E0B' : '#10B981',
                  color: '#000000',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                }}
              >
                {isSubmitting && <RefreshCw size={14} className="animate-spin" />}
                <span>
                  {archiveActionType === 'ARCHIVE' ? 'Confirm Archival' : 'Confirm Reactivation'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

export default function SubjectsPage() {
  return (
    <Suspense
      fallback={
        <div style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
          <RefreshCw size={32} className="animate-spin" style={{ margin: '0 auto 1rem', color: 'var(--gold-primary)' }} />
          <p>Loading subject catalog...</p>
        </div>
      }
    >
      <SubjectsContent />
    </Suspense>
  );
}
