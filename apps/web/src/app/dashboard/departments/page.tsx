'use client';

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth, TenantWorkspace } from '@/context/auth-context';
import { apiFetch } from '@/lib/api-client';
import {
  Building2,
  Plus,
  Search,
  Filter,
  ArrowLeft,
  ChevronRight,
  ChevronLeft,
  AlertCircle,
  CheckCircle2,
  Users,
  Briefcase,
  Layers,
  Archive,
  RotateCcw,
  Edit2,
  X,
  RefreshCw,
  FolderTree,
  AlertTriangle,
  School,
  BookOpen
} from 'lucide-react';

interface CampusItem {
  id: string;
  name: string;
  code: string;
}

interface DepartmentItem {
  id: string;
  tenantId: string;
  schoolId: string;
  campusId?: string | null;
  campus?: CampusItem | null;
  name: string;
  code?: string | null;
  description?: string | null;
  status: 'ACTIVE' | 'ARCHIVED';
  createdAt: string;
  updatedAt: string;
  _count?: {
    staffProfiles: number;
  };
}

function DepartmentsContent() {
  const { user, workspaces, activeWorkspace, isLoading, isAuthenticated } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const querySchoolId = searchParams.get('schoolId');

  // School & Filter states
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>('');
  const [campuses, setCampuses] = useState<CampusItem[]>([]);
  const [selectedCampusId, setSelectedCampusId] = useState<string>('ALL');
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');

  // Data states
  const [departments, setDepartments] = useState<DepartmentItem[]>([]);
  const [totalDepartments, setTotalDepartments] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(10);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Create Modal State
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [createName, setCreateName] = useState('');
  const [createCode, setCreateCode] = useState('');
  const [createDescription, setCreateDescription] = useState('');
  const [createScope, setCreateScope] = useState<'SCHOOL_WIDE' | 'CAMPUS'>('SCHOOL_WIDE');
  const [createCampusId, setCreateCampusId] = useState<string>('');
  const [createError, setCreateError] = useState<string | null>(null);

  // Edit Modal State
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingDepartment, setEditingDepartment] = useState<DepartmentItem | null>(null);
  const [editName, setEditName] = useState('');
  const [editCode, setEditCode] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editScope, setEditScope] = useState<'SCHOOL_WIDE' | 'CAMPUS'>('SCHOOL_WIDE');
  const [editCampusId, setEditCampusId] = useState<string>('');
  const [editError, setEditError] = useState<string | null>(null);

  // Archive / Unarchive Confirmation Modal State
  const [isArchiveModalOpen, setIsArchiveModalOpen] = useState(false);
  const [targetDepartment, setTargetDepartment] = useState<DepartmentItem | null>(null);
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
    const timer = setTimeout(() => setDebouncedSearch(searchQuery), 400);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Derive active school
  useEffect(() => {
    if (querySchoolId) {
      setSelectedSchoolId(querySchoolId);
    } else if (activeWorkspace?.schoolId) {
      setSelectedSchoolId(activeWorkspace.schoolId);
    } else if (availableSchools.length > 0) {
      setSelectedSchoolId(availableSchools[0].id);
    }
  }, [querySchoolId, activeWorkspace, availableSchools]);

  // Load campuses for the selected school
  useEffect(() => {
    if (!selectedSchoolId) return;
    let mounted = true;
    async function loadCampuses() {
      try {
        const res = await apiFetch<any>(`/api/v1/academics/campuses?schoolId=${selectedSchoolId}`);
        if (mounted && res.success && Array.isArray(res.data)) {
          setCampuses(res.data);
          if (activeWorkspace?.campusId && res.data.some((c: any) => c.id === activeWorkspace.campusId)) {
            setSelectedCampusId(activeWorkspace.campusId);
            setCreateCampusId(activeWorkspace.campusId);
            setCreateScope('CAMPUS');
          } else if (res.data.length > 0) {
            setCreateCampusId(res.data[0].id);
          }
        }
      } catch (e) {
        console.error('Failed to load campuses:', e);
      }
    }
    loadCampuses();
    return () => { mounted = false; };
  }, [selectedSchoolId, activeWorkspace?.campusId]);

  // Fetch departments
  const fetchDepartments = useCallback(async () => {
    if (!selectedSchoolId) return;
    setLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams();
      params.set('schoolId', selectedSchoolId);
      params.set('page', String(page));
      params.set('limit', String(pageSize));

      if (debouncedSearch.trim()) params.set('q', debouncedSearch.trim());
      if (selectedStatus && selectedStatus !== 'ALL') params.set('status', selectedStatus);
      if (selectedCampusId === 'SCHOOL_WIDE') {
        params.set('scope', 'SCHOOL_WIDE');
      } else if (selectedCampusId.endsWith(':STRICT')) {
        const cId = selectedCampusId.split(':')[0];
        params.set('campusId', cId);
        params.set('scope', 'CAMPUS_STRICT');
      } else if (selectedCampusId.endsWith(':COMBINED')) {
        const cId = selectedCampusId.split(':')[0];
        params.set('campusId', cId);
        params.set('scope', 'CAMPUS_COMBINED');
      } else if (selectedCampusId && selectedCampusId !== 'ALL') {
        params.set('campusId', selectedCampusId);
      }

      const res = await apiFetch<{
        items: DepartmentItem[];
        total: number;
        page: number;
        pageSize: number;
        totalPages: number;
      }>(`api/v1/departments?${params.toString()}`);

      if (res.data) {
        setDepartments(res.data.items || []);
        setTotalDepartments(res.data.total || 0);
        setTotalPages(res.data.totalPages || 1);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load departments');
      setDepartments([]);
    } finally {
      setLoading(false);
    }
  }, [selectedSchoolId, debouncedSearch, selectedStatus, selectedCampusId, page, pageSize]);

  useEffect(() => {
    if (selectedSchoolId) {
      fetchDepartments();
    }
  }, [selectedSchoolId, fetchDepartments]);

  // Handle Create Department
  const handleCreateDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSchoolId) {
      setCreateError('Please select an active school first');
      return;
    }

    if (!createName.trim()) {
      setCreateError('Department name is required');
      return;
    }

    if (createScope === 'CAMPUS' && !createCampusId) {
      setCreateError('Please select an assigned campus');
      return;
    }

    setIsSubmitting(true);
    setCreateError(null);

    try {
      const payload: any = {
        name: createName.trim(),
        campusId: createScope === 'CAMPUS' ? createCampusId : null,
      };
      if (createCode.trim()) payload.code = createCode.trim().toUpperCase();
      if (createDescription.trim()) payload.description = createDescription.trim();

      await apiFetch(`api/v1/departments?schoolId=${selectedSchoolId}`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      setMessage(`Department "${createName.trim()}" created successfully!`);
      setTimeout(() => setMessage(null), 4000);
      setIsCreateModalOpen(false);
      setCreateName('');
      setCreateCode('');
      setCreateDescription('');
      fetchDepartments();
    } catch (err: any) {
      if (err.statusCode === 409 || err.message?.includes('already exists')) {
        setCreateError(
          createScope === 'CAMPUS'
            ? `A department named "${createName.trim()}" already exists in this campus.`
            : `A school-wide department named "${createName.trim()}" already exists in this school.`
        );
      } else {
        setCreateError(err.message || 'Failed to create department');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // Open Edit Modal
  const openEditModal = (dept: DepartmentItem) => {
    setEditingDepartment(dept);
    setEditName(dept.name);
    setEditCode(dept.code || '');
    setEditDescription(dept.description || '');
    setEditScope(dept.campusId ? 'CAMPUS' : 'SCHOOL_WIDE');
    setEditCampusId(dept.campusId || (campuses[0]?.id || ''));
    setEditError(null);
    setIsEditModalOpen(true);
  };

  // Handle Update Department
  const handleUpdateDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDepartment || !selectedSchoolId) return;

    if (!editName.trim()) {
      setEditError('Department name is required');
      return;
    }

    if (editScope === 'CAMPUS' && !editCampusId) {
      setEditError('Please select an assigned campus');
      return;
    }

    setIsSubmitting(true);
    setEditError(null);

    try {
      const payload: any = {
        name: editName.trim(),
        code: editCode.trim() ? editCode.trim().toUpperCase() : null,
        description: editDescription.trim() ? editDescription.trim() : null,
        campusId: editScope === 'CAMPUS' ? editCampusId : null,
      };

      await apiFetch(`api/v1/departments/${editingDepartment.id}?schoolId=${selectedSchoolId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });

      setMessage(`Department "${editName.trim()}" updated successfully!`);
      setTimeout(() => setMessage(null), 4000);
      setIsEditModalOpen(false);
      setEditingDepartment(null);
      fetchDepartments();
    } catch (err: any) {
      if (err.statusCode === 409 || err.message?.includes('already exists')) {
        setEditError(
          editScope === 'CAMPUS'
            ? `A department named "${editName.trim()}" already exists in this campus.`
            : `A school-wide department named "${editName.trim()}" already exists in this school.`
        );
      } else {
        setEditError(err.message || 'Failed to update department');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // Open Archive / Unarchive Modal
  const openActionModal = (dept: DepartmentItem, action: 'ARCHIVE' | 'UNARCHIVE') => {
    setTargetDepartment(dept);
    setArchiveActionType(action);
    setActionError(null);
    setIsArchiveModalOpen(true);
  };

  // Handle Archive / Unarchive Confirmation
  const handleConfirmAction = async () => {
    if (!targetDepartment || !selectedSchoolId) return;

    setIsSubmitting(true);
    setActionError(null);

    try {
      const endpoint = archiveActionType === 'ARCHIVE'
        ? `api/v1/departments/${targetDepartment.id}/archive?schoolId=${selectedSchoolId}`
        : `api/v1/departments/${targetDepartment.id}/unarchive?schoolId=${selectedSchoolId}`;

      await apiFetch(endpoint, {
        method: 'POST',
      });

      setMessage(
        archiveActionType === 'ARCHIVE'
          ? `Department "${targetDepartment.name}" archived successfully.`
          : `Department "${targetDepartment.name}" reactivated successfully.`
      );
      setTimeout(() => setMessage(null), 4000);
      setIsArchiveModalOpen(false);
      setTargetDepartment(null);
      fetchDepartments();
    } catch (err: any) {
      setActionError(err.message || `Failed to ${archiveActionType.toLowerCase()} department`);
    } finally {
      setIsSubmitting(false);
    }
  };

  useEffect(() => {
    if (!isLoading && (!isAuthenticated || !user)) {
      router.push('/login');
    }
  }, [isLoading, isAuthenticated, user, router]);

  if (isLoading || !isAuthenticated || !user) {
    return (
      <main style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <p style={{ color: 'var(--text-secondary)' }}>Loading department management...</p>
      </main>
    );
  }

  return (
    <main style={{ minHeight: '100vh', padding: '1.5rem clamp(0.75rem, 3vw, 1.5rem)', display: 'flex', flexDirection: 'column', gap: '1.5rem', maxWidth: '1200px', margin: '0 auto' }}>
      {/* Navigation Header */}
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '1.25rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
          <Link
            href="/dashboard"
            className="btn-secondary"
            style={{ padding: '0.5rem 0.75rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
          >
            <ArrowLeft size={16} />
            <span>Dashboard</span>
          </Link>
          <div>
            <h1 style={{ fontSize: '1.45rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
              <FolderTree size={26} color="var(--gold-glow)" />
              <span>Department <span className="gold-gradient-text">Management</span></span>
            </h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Organizational Divisions, Staff Headcounts & Faculty Structuring
            </p>
          </div>
        </div>

        {/* School Context Selector */}
        {availableSchools.length > 1 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <School size={16} color="var(--text-muted)" />
            <select
              id="school-context-select"
              value={selectedSchoolId}
              onChange={(e) => {
                setSelectedSchoolId(e.target.value);
                setPage(1);
              }}
              className="select-field"
              style={{
                background: 'var(--bg-secondary)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '8px',
                padding: '0.45rem 0.85rem',
                color: 'var(--text-primary)',
                fontSize: '0.85rem'
              }}
            >
              {availableSchools.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>
          </div>
        )}
      </header>

      {/* Segmented Navigation Tab Switcher */}
      <div style={{ display: 'flex', gap: '0.5rem', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.5rem', flexWrap: 'wrap' }}>
        <Link
          href={`/dashboard/staff${selectedSchoolId ? `?schoolId=${selectedSchoolId}` : ''}`}
          style={{
            padding: '0.6rem 1.25rem',
            borderRadius: '8px',
            fontSize: '0.9rem',
            fontWeight: 600,
            color: 'var(--text-secondary)',
            textDecoration: 'none',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            transition: 'all 0.2s ease',
          }}
          onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--text-primary)')}
          onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--text-secondary)')}
        >
          <Users size={16} />
          <span>Personnel Directory</span>
        </Link>

        <button
          style={{
            padding: '0.6rem 1.25rem',
            borderRadius: '8px',
            fontSize: '0.9rem',
            fontWeight: 700,
            background: 'rgba(245, 158, 11, 0.15)',
            color: 'var(--gold-glow)',
            border: '1px solid rgba(245, 158, 11, 0.3)',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            cursor: 'default',
          }}
        >
          <FolderTree size={16} />
          <span>Departments ({totalDepartments})</span>
        </button>

        <Link
          href={`/dashboard/subjects?schoolId=${selectedSchoolId}`}
          style={{
            padding: '0.6rem 1.25rem',
            borderRadius: '8px',
            fontSize: '0.9rem',
            fontWeight: 600,
            color: 'var(--text-secondary)',
            textDecoration: 'none',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            transition: 'all 0.2s ease',
          }}
          onMouseEnter={(e) => (e.currentTarget.style.color = 'var(--text-primary)')}
          onMouseLeave={(e) => (e.currentTarget.style.color = 'var(--text-secondary)')}
        >
          <BookOpen size={16} />
          <span>Subject Catalog</span>
        </Link>
      </div>

      {/* Alerts */}
      {message && (
        <div style={{
          background: 'rgba(16, 185, 129, 0.15)',
          border: '1px solid #10B981',
          color: '#6EE7B7',
          padding: '0.75rem 1.25rem',
          borderRadius: '10px',
          display: 'flex',
          alignItems: 'center',
          gap: '0.5rem',
          fontSize: '0.9rem',
          fontWeight: 600
        }}>
          <CheckCircle2 size={18} />
          <span>{message}</span>
        </div>
      )}

      {error && (
        <div style={{
          background: 'var(--danger-bg)',
          border: '1px solid var(--danger)',
          color: '#FCA5A5',
          padding: '0.75rem 1.25rem',
          borderRadius: '10px',
          display: 'flex',
          alignItems: 'center',
          gap: '0.5rem',
          fontSize: '0.9rem',
          fontWeight: 600
        }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {/* Actions and Filter Bar */}
      <section className="glass-panel" style={{ padding: '1.25rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
          {/* Search Input */}
          <div style={{ position: 'relative', flex: '1 1 280px', maxWidth: '400px' }}>
            <Search size={16} color="var(--text-muted)" style={{ position: 'absolute', left: '0.85rem', top: '50%', transform: 'translateY(-50%)' }} />
            <input
              id="department-search-input"
              type="text"
              placeholder="Search departments by name or code..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                width: '100%',
                padding: '0.65rem 0.85rem 0.65rem 2.4rem',
                background: 'var(--bg-input)',
                border: '1px solid var(--border-subtle)',
                borderRadius: '8px',
                color: 'var(--text-primary)',
                fontSize: '0.85rem',
                outline: 'none'
              }}
            />
          </div>

          {/* Filters & Actions */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            {/* Campus Scope Filter */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <School size={15} color="var(--text-muted)" />
              <select
                id="department-campus-filter"
                value={selectedCampusId}
                onChange={(e) => {
                  setSelectedCampusId(e.target.value);
                  setPage(1);
                }}
                className="select-field"
                style={{
                  background: 'var(--bg-secondary)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: '8px',
                  padding: '0.6rem 0.85rem',
                  color: 'var(--text-primary)',
                  fontSize: '0.85rem'
                }}
              >
                <option value="ALL">All Departments (School & All Campuses)</option>
                <option value="SCHOOL_WIDE">School-Wide Departments Only</option>
                {campuses.map((c) => (
                  <React.Fragment key={c.id}>
                    <option value={`${c.id}:STRICT`}>
                      {c.name} (Strictly Campus-Only)
                    </option>
                    <option value={`${c.id}:COMBINED`}>
                      {c.name} (Campus + School-Wide)
                    </option>
                  </React.Fragment>
                ))}
              </select>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Filter size={15} color="var(--text-muted)" />
              <select
                id="department-status-filter"
                value={selectedStatus}
                onChange={(e) => {
                  setSelectedStatus(e.target.value);
                  setPage(1);
                }}
                className="select-field"
                style={{
                  background: 'var(--bg-secondary)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: '8px',
                  padding: '0.6rem 0.85rem',
                  color: 'var(--text-primary)',
                  fontSize: '0.85rem'
                }}
              >
                <option value="ALL">All Statuses</option>
                <option value="ACTIVE">Active Only</option>
                <option value="ARCHIVED">Archived Only</option>
              </select>
            </div>

            <button
              id="create-department-btn"
              onClick={() => {
                setCreateError(null);
                setCreateName('');
                setCreateCode('');
                setCreateDescription('');
                const activeCampus = selectedCampusId.includes(':')
                  ? selectedCampusId.split(':')[0]
                  : (selectedCampusId !== 'ALL' && selectedCampusId !== 'SCHOOL_WIDE' ? selectedCampusId : null);
                if (activeCampus) {
                  setCreateScope('CAMPUS');
                  setCreateCampusId(activeCampus);
                } else if (activeWorkspace?.campusId) {
                  setCreateScope('CAMPUS');
                  setCreateCampusId(activeWorkspace.campusId);
                } else {
                  setCreateScope('SCHOOL_WIDE');
                  if (campuses.length > 0) setCreateCampusId(campuses[0].id);
                }
                setIsCreateModalOpen(true);
              }}
              className="btn-primary"
              style={{ width: 'auto', padding: '0.6rem 1.25rem', fontSize: '0.85rem' }}
            >
              <Plus size={16} />
              <span>Create Department</span>
            </button>
          </div>
        </div>
      </section>

      {/* Departments Table */}
      <section className="glass-panel" style={{ padding: '0', overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.875rem' }}>
            <thead>
              <tr style={{ background: 'rgba(255, 255, 255, 0.03)', borderBottom: '1px solid var(--border-subtle)' }}>
                <th style={{ padding: '1rem 1.25rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Department</th>
                <th style={{ padding: '1rem 1.25rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Code</th>
                <th style={{ padding: '1rem 1.25rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Description</th>
                <th style={{ padding: '1rem 1.25rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Scope</th>
                <th style={{ padding: '1rem 1.25rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Status</th>
                <th style={{ padding: '1rem 1.25rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Assigned Staff</th>
                <th style={{ padding: '1rem 1.25rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Created</th>
                <th style={{ padding: '1rem 1.25rem', fontWeight: 600, color: 'var(--text-secondary)', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                    <RefreshCw size={24} className="animate-spin" style={{ margin: '0 auto 0.75rem auto' }} />
                    <p>Loading departments...</p>
                  </td>
                </tr>
              ) : departments.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ padding: '3.5rem 1.5rem', textAlign: 'center' }}>
                    <div style={{ maxWidth: '360px', margin: '0 auto', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem' }}>
                      <div style={{
                        width: '50px',
                        height: '50px',
                        borderRadius: '12px',
                        background: 'rgba(245, 158, 11, 0.1)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: 'var(--gold-glow)'
                      }}>
                        <FolderTree size={24} />
                      </div>
                      <h3 style={{ fontSize: '1.05rem', fontWeight: 700 }}>No departments found</h3>
                      <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                        {debouncedSearch || selectedStatus !== 'ALL'
                          ? 'No departments match your current filter criteria.'
                          : 'Create your first organizational department to categorize faculty and staff.'}
                      </p>
                      {!debouncedSearch && selectedStatus === 'ALL' && (
                        <button
                          onClick={() => setIsCreateModalOpen(true)}
                          className="btn-primary"
                          style={{ width: 'auto', padding: '0.55rem 1.2rem', marginTop: '0.5rem', fontSize: '0.85rem' }}
                        >
                          <Plus size={15} />
                          <span>Create Department</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                departments.map((dept) => {
                  const isActive = dept.status === 'ACTIVE';
                  const staffCount = dept._count?.staffProfiles ?? 0;

                  return (
                    <tr
                      key={dept.id}
                      style={{
                        borderBottom: '1px solid var(--border-subtle)',
                        transition: 'background 0.2s',
                        opacity: isActive ? 1 : 0.75,
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(255, 255, 255, 0.02)')}
                      onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                    >
                      {/* Name */}
                      <td style={{ padding: '1rem 1.25rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                          <div style={{
                            width: '32px',
                            height: '32px',
                            borderRadius: '8px',
                            background: isActive ? 'rgba(20, 184, 166, 0.15)' : 'rgba(100, 116, 139, 0.15)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: isActive ? 'var(--teal-accent)' : 'var(--text-muted)'
                          }}>
                            <Building2 size={16} />
                          </div>
                          <div>
                            <strong style={{ display: 'block', color: 'var(--text-primary)', fontSize: '0.9rem' }}>
                              {dept.name}
                            </strong>
                            <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>ID: {dept.id.slice(0, 8)}...</span>
                          </div>
                        </div>
                      </td>

                      {/* Code */}
                      <td style={{ padding: '1rem 1.25rem' }}>
                        {dept.code ? (
                          <span style={{
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            padding: '3px 8px',
                            borderRadius: '5px',
                            background: 'rgba(245, 158, 11, 0.15)',
                            color: 'var(--gold-glow)',
                            fontFamily: 'monospace'
                          }}>
                            {dept.code}
                          </span>
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>—</span>
                        )}
                      </td>

                      {/* Description */}
                      <td style={{ padding: '1rem 1.25rem', maxWidth: '240px' }}>
                        <span style={{
                          color: 'var(--text-secondary)',
                          fontSize: '0.82rem',
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden'
                        }}>
                          {dept.description || '—'}
                        </span>
                      </td>

                      {/* Scope */}
                      <td style={{ padding: '1rem 1.25rem' }}>
                        {dept.campusId && dept.campus ? (
                          <span
                            id={`scope-badge-${dept.id}`}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.35rem',
                              fontSize: '0.75rem',
                              fontWeight: 600,
                              padding: '3px 8px',
                              borderRadius: '6px',
                              background: 'rgba(20, 184, 166, 0.12)',
                              color: 'var(--teal-accent)',
                              border: '1px solid rgba(20, 184, 166, 0.25)'
                            }}
                          >
                            <School size={13} />
                            <span>Campus: {dept.campus.name}</span>
                          </span>
                        ) : (
                          <span
                            id={`scope-badge-${dept.id}`}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.35rem',
                              fontSize: '0.75rem',
                              fontWeight: 600,
                              padding: '3px 8px',
                              borderRadius: '6px',
                              background: 'rgba(99, 102, 241, 0.12)',
                              color: '#A5B4FC',
                              border: '1px solid rgba(99, 102, 241, 0.25)'
                            }}
                          >
                            <Building2 size={13} />
                            <span>School-Wide</span>
                          </span>
                        )}
                      </td>

                      {/* Status */}
                      <td style={{ padding: '1rem 1.25rem' }}>
                        <span style={{
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          padding: '3px 8px',
                          borderRadius: '6px',
                          background: isActive ? 'rgba(16, 185, 129, 0.15)' : 'rgba(148, 163, 184, 0.15)',
                          color: isActive ? '#34D399' : '#94A3B8',
                          border: `1px solid ${isActive ? 'rgba(16, 185, 129, 0.3)' : 'rgba(148, 163, 184, 0.3)'}`
                        }}>
                          {dept.status}
                        </span>
                      </td>

                      {/* Staff Count */}
                      <td style={{ padding: '1rem 1.25rem' }}>
                        <Link
                          href={`/dashboard/staff?schoolId=${selectedSchoolId}&departmentId=${dept.id}`}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.4rem',
                            color: staffCount > 0 ? 'var(--teal-accent)' : 'var(--text-muted)',
                            textDecoration: 'none',
                            fontWeight: 600,
                            fontSize: '0.85rem'
                          }}
                        >
                          <Users size={14} />
                          <span>{staffCount} {staffCount === 1 ? 'member' : 'members'}</span>
                        </Link>
                      </td>

                      {/* Created */}
                      <td style={{ padding: '1rem 1.25rem', color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                        {new Date(dept.createdAt).toLocaleDateString()}
                      </td>

                      {/* Actions */}
                      <td style={{ padding: '1rem 1.25rem', textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                          <button
                            id={`edit-dept-${dept.id}`}
                            onClick={() => openEditModal(dept)}
                            title="Edit Department"
                            style={{
                              background: 'rgba(255, 255, 255, 0.05)',
                              border: '1px solid var(--border-subtle)',
                              borderRadius: '6px',
                              padding: '0.35rem 0.55rem',
                              color: 'var(--text-primary)',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.3rem',
                              fontSize: '0.78rem'
                            }}
                          >
                            <Edit2 size={13} />
                            <span>Edit</span>
                          </button>

                          {isActive ? (
                            <button
                              id={`archive-dept-${dept.id}`}
                              onClick={() => openActionModal(dept, 'ARCHIVE')}
                              title="Archive Department"
                              style={{
                                background: 'rgba(239, 68, 68, 0.1)',
                                border: '1px solid rgba(239, 68, 68, 0.3)',
                                borderRadius: '6px',
                                padding: '0.35rem 0.55rem',
                                color: '#FCA5A5',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.3rem',
                                fontSize: '0.78rem'
                              }}
                            >
                              <Archive size={13} />
                              <span>Archive</span>
                            </button>
                          ) : (
                            <button
                              id={`unarchive-dept-${dept.id}`}
                              onClick={() => openActionModal(dept, 'UNARCHIVE')}
                              title="Reactivate Department"
                              style={{
                                background: 'rgba(16, 185, 129, 0.1)',
                                border: '1px solid rgba(16, 185, 129, 0.3)',
                                borderRadius: '6px',
                                padding: '0.35rem 0.55rem',
                                color: '#6EE7B7',
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.3rem',
                                fontSize: '0.78rem'
                              }}
                            >
                              <RotateCcw size={13} />
                              <span>Reactivate</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        {totalPages > 1 && (
          <div style={{
            padding: '1rem 1.25rem',
            borderTop: '1px solid var(--border-subtle)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: '0.85rem'
          }}>
            <span style={{ color: 'var(--text-secondary)' }}>
              Showing {departments.length} of {totalDepartments} departments
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <button
                disabled={page <= 1 || loading}
                onClick={() => setPage(p => Math.max(1, p - 1))}
                className="btn-secondary"
                style={{ padding: '0.35rem 0.65rem' }}
              >
                <ChevronLeft size={16} />
                <span>Previous</span>
              </button>
              <span style={{ color: 'var(--text-primary)', fontWeight: 600, padding: '0 0.5rem' }}>
                Page {page} of {totalPages}
              </span>
              <button
                disabled={page >= totalPages || loading}
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                className="btn-secondary"
                style={{ padding: '0.35rem 0.65rem' }}
              >
                <span>Next</span>
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Create Department Modal */}
      {isCreateModalOpen && (
        <div className="modal-overlay">
          <div className="glass-panel modal-dialog" style={{ maxWidth: '500px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ fontSize: '1.2rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <FolderTree size={20} color="var(--gold-glow)" />
                <span>Create Department</span>
              </h3>
              <button
                onClick={() => setIsCreateModalOpen(false)}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
              >
                <X size={18} />
              </button>
            </div>

            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Add a new faculty, academic division, or administrative department to this school.
            </p>

            {createError && (
              <div style={{
                background: 'var(--danger-bg)',
                border: '1px solid var(--danger)',
                color: '#FCA5A5',
                padding: '0.65rem 0.85rem',
                borderRadius: '8px',
                fontSize: '0.85rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem'
              }}>
                <AlertCircle size={16} style={{ flexShrink: 0 }} />
                <span>{createError}</span>
              </div>
            )}

            <form onSubmit={handleCreateDepartment} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '0.35rem' }}>
                  Department Scope *
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', marginBottom: '0.5rem' }}>
                  <button
                    type="button"
                    id="create-scope-schoolwide-btn"
                    onClick={() => setCreateScope('SCHOOL_WIDE')}
                    style={{
                      padding: '0.6rem 0.85rem',
                      borderRadius: '8px',
                      border: createScope === 'SCHOOL_WIDE' ? '1px solid var(--gold-glow)' : '1px solid var(--border-subtle)',
                      background: createScope === 'SCHOOL_WIDE' ? 'rgba(245, 158, 11, 0.15)' : 'var(--bg-input)',
                      color: createScope === 'SCHOOL_WIDE' ? 'var(--gold-glow)' : 'var(--text-secondary)',
                      fontWeight: 600,
                      fontSize: '0.82rem',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.4rem'
                    }}
                  >
                    <Building2 size={15} />
                    <span>School-Wide</span>
                  </button>
                  <button
                    type="button"
                    id="create-scope-campus-btn"
                    onClick={() => {
                      setCreateScope('CAMPUS');
                      if (!createCampusId && campuses.length > 0) setCreateCampusId(campuses[0].id);
                    }}
                    style={{
                      padding: '0.6rem 0.85rem',
                      borderRadius: '8px',
                      border: createScope === 'CAMPUS' ? '1px solid var(--teal-accent)' : '1px solid var(--border-subtle)',
                      background: createScope === 'CAMPUS' ? 'rgba(20, 184, 166, 0.15)' : 'var(--bg-input)',
                      color: createScope === 'CAMPUS' ? 'var(--teal-accent)' : 'var(--text-secondary)',
                      fontWeight: 600,
                      fontSize: '0.82rem',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.4rem'
                    }}
                  >
                    <School size={15} />
                    <span>Specific Campus</span>
                  </button>
                </div>
                {createScope === 'CAMPUS' && (
                  <div style={{ marginTop: '0.5rem' }}>
                    <label style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Assigned Campus *</label>
                    <select
                      id="create-dept-campus-select"
                      value={createCampusId}
                      onChange={(e) => setCreateCampusId(e.target.value)}
                      className="select-field"
                      style={{
                        width: '100%',
                        marginTop: '0.25rem',
                        padding: '0.6rem 0.85rem',
                        background: 'var(--bg-input)',
                        border: '1px solid var(--border-subtle)',
                        borderRadius: '8px',
                        color: 'var(--text-primary)',
                        fontSize: '0.85rem'
                      }}
                    >
                      {campuses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.code})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Department Name *</label>
                <input
                  id="create-dept-name-input"
                  type="text"
                  required
                  placeholder="e.g. Science & Mathematics, Languages, Arts..."
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '0.65rem 0.85rem',
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '8px',
                    color: 'var(--text-primary)',
                    marginTop: '0.25rem',
                    outline: 'none'
                  }}
                />
              </div>

              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Department Code (Optional)</label>
                <input
                  id="create-dept-code-input"
                  type="text"
                  placeholder="e.g. SCI, MATH, LANG..."
                  value={createCode}
                  onChange={(e) => setCreateCode(e.target.value.toUpperCase())}
                  style={{
                    width: '100%',
                    padding: '0.65rem 0.85rem',
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '8px',
                    color: 'var(--text-primary)',
                    marginTop: '0.25rem',
                    outline: 'none',
                    fontFamily: 'monospace'
                  }}
                />
              </div>

              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Description (Optional)</label>
                <textarea
                  id="create-dept-desc-input"
                  rows={3}
                  placeholder="Summary of responsibilities or academic disciplines covered..."
                  value={createDescription}
                  onChange={(e) => setCreateDescription(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '0.65rem 0.85rem',
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '8px',
                    color: 'var(--text-primary)',
                    marginTop: '0.25rem',
                    outline: 'none'
                  }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1rem' }}>
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="btn-secondary"
                  style={{ width: 'auto' }}
                >
                  Cancel
                </button>
                <button
                  id="submit-create-dept-btn"
                  type="submit"
                  disabled={isSubmitting || !createName.trim()}
                  className="btn-primary"
                  style={{ width: 'auto' }}
                >
                  {isSubmitting ? 'Creating...' : 'Create Department'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Department Modal */}
      {isEditModalOpen && editingDepartment && (
        <div className="modal-overlay">
          <div className="glass-panel modal-dialog" style={{ maxWidth: '500px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ fontSize: '1.2rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Edit2 size={18} color="var(--gold-glow)" />
                <span>Edit Department</span>
              </h3>
              <button
                onClick={() => setIsEditModalOpen(false)}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
              >
                <X size={18} />
              </button>
            </div>

            {editError && (
              <div style={{
                background: 'var(--danger-bg)',
                border: '1px solid var(--danger)',
                color: '#FCA5A5',
                padding: '0.65rem 0.85rem',
                borderRadius: '8px',
                fontSize: '0.85rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem'
              }}>
                <AlertCircle size={16} style={{ flexShrink: 0 }} />
                <span>{editError}</span>
              </div>
            )}

            <form onSubmit={handleUpdateDepartment} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '0.35rem' }}>
                  Department Scope *
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', marginBottom: '0.5rem' }}>
                  <button
                    type="button"
                    id="edit-scope-schoolwide-btn"
                    onClick={() => setEditScope('SCHOOL_WIDE')}
                    style={{
                      padding: '0.6rem 0.85rem',
                      borderRadius: '8px',
                      border: editScope === 'SCHOOL_WIDE' ? '1px solid var(--gold-glow)' : '1px solid var(--border-subtle)',
                      background: editScope === 'SCHOOL_WIDE' ? 'rgba(245, 158, 11, 0.15)' : 'var(--bg-input)',
                      color: editScope === 'SCHOOL_WIDE' ? 'var(--gold-glow)' : 'var(--text-secondary)',
                      fontWeight: 600,
                      fontSize: '0.82rem',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.4rem'
                    }}
                  >
                    <Building2 size={15} />
                    <span>School-Wide</span>
                  </button>
                  <button
                    type="button"
                    id="edit-scope-campus-btn"
                    onClick={() => {
                      setEditScope('CAMPUS');
                      if (!editCampusId && campuses.length > 0) setEditCampusId(campuses[0].id);
                    }}
                    style={{
                      padding: '0.6rem 0.85rem',
                      borderRadius: '8px',
                      border: editScope === 'CAMPUS' ? '1px solid var(--teal-accent)' : '1px solid var(--border-subtle)',
                      background: editScope === 'CAMPUS' ? 'rgba(20, 184, 166, 0.15)' : 'var(--bg-input)',
                      color: editScope === 'CAMPUS' ? 'var(--teal-accent)' : 'var(--text-secondary)',
                      fontWeight: 600,
                      fontSize: '0.82rem',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.4rem'
                    }}
                  >
                    <School size={15} />
                    <span>Specific Campus</span>
                  </button>
                </div>
                {editScope === 'CAMPUS' && (
                  <div style={{ marginTop: '0.5rem' }}>
                    <label style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Assigned Campus *</label>
                    <select
                      id="edit-dept-campus-select"
                      value={editCampusId}
                      onChange={(e) => setEditCampusId(e.target.value)}
                      className="select-field"
                      style={{
                        width: '100%',
                        marginTop: '0.25rem',
                        padding: '0.6rem 0.85rem',
                        background: 'var(--bg-input)',
                        border: '1px solid var(--border-subtle)',
                        borderRadius: '8px',
                        color: 'var(--text-primary)',
                        fontSize: '0.85rem'
                      }}
                    >
                      {campuses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.code})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Department Name *</label>
                <input
                  id="edit-dept-name-input"
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '0.65rem 0.85rem',
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '8px',
                    color: 'var(--text-primary)',
                    marginTop: '0.25rem',
                    outline: 'none'
                  }}
                />
              </div>

              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Department Code</label>
                <input
                  id="edit-dept-code-input"
                  type="text"
                  value={editCode}
                  onChange={(e) => setEditCode(e.target.value.toUpperCase())}
                  style={{
                    width: '100%',
                    padding: '0.65rem 0.85rem',
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '8px',
                    color: 'var(--text-primary)',
                    marginTop: '0.25rem',
                    outline: 'none',
                    fontFamily: 'monospace'
                  }}
                />
              </div>

              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Description</label>
                <textarea
                  id="edit-dept-desc-input"
                  rows={3}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '0.65rem 0.85rem',
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '8px',
                    color: 'var(--text-primary)',
                    marginTop: '0.25rem',
                    outline: 'none'
                  }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1rem' }}>
                <button
                  type="button"
                  onClick={() => setIsEditModalOpen(false)}
                  className="btn-secondary"
                  style={{ width: 'auto' }}
                >
                  Cancel
                </button>
                <button
                  id="submit-edit-dept-btn"
                  type="submit"
                  disabled={isSubmitting || !editName.trim()}
                  className="btn-primary"
                  style={{ width: 'auto' }}
                >
                  {isSubmitting ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Archive / Unarchive Confirmation Modal */}
      {isArchiveModalOpen && targetDepartment && (
        <div className="modal-overlay">
          <div className="glass-panel modal-dialog" style={{ maxWidth: '480px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <div style={{
                width: '40px',
                height: '40px',
                borderRadius: '10px',
                background: archiveActionType === 'ARCHIVE' ? 'rgba(239, 68, 68, 0.15)' : 'rgba(16, 185, 129, 0.15)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: archiveActionType === 'ARCHIVE' ? '#F87171' : '#34D399'
              }}>
                {archiveActionType === 'ARCHIVE' ? <Archive size={20} /> : <RotateCcw size={20} />}
              </div>
              <div>
                <h3 style={{ fontSize: '1.2rem', fontWeight: 700 }}>
                  {archiveActionType === 'ARCHIVE' ? 'Archive Department' : 'Reactivate Department'}
                </h3>
                <span style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                  {targetDepartment.name}
                </span>
              </div>
            </div>

            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', lineHeight: 1.5 }}>
              {archiveActionType === 'ARCHIVE' ? (
                <>
                  Archiving this department will prevent any <strong>new staff assignments</strong>. Existing staff profiles will permanently retain their historical department link for audit and record integrity.
                </>
              ) : (
                <>
                  Reactivating this department will restore it to <strong>ACTIVE</strong> status and make it available again for staff registrations and profile assignments.
                </>
              )}
            </p>

            {actionError && (
              <div style={{
                background: 'var(--danger-bg)',
                border: '1px solid var(--danger)',
                color: '#FCA5A5',
                padding: '0.65rem 0.85rem',
                borderRadius: '8px',
                fontSize: '0.85rem'
              }}>
                {actionError}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1rem' }}>
              <button
                type="button"
                onClick={() => setIsArchiveModalOpen(false)}
                className="btn-secondary"
                style={{ width: 'auto' }}
              >
                Cancel
              </button>
              <button
                id="confirm-dept-action-btn"
                onClick={handleConfirmAction}
                disabled={isSubmitting}
                className={archiveActionType === 'ARCHIVE' ? 'btn-secondary' : 'btn-primary'}
                style={{
                  width: 'auto',
                  background: archiveActionType === 'ARCHIVE' ? 'rgba(239, 68, 68, 0.2)' : undefined,
                  borderColor: archiveActionType === 'ARCHIVE' ? '#EF4444' : undefined,
                  color: archiveActionType === 'ARCHIVE' ? '#FCA5A5' : undefined,
                }}
              >
                {isSubmitting
                  ? (archiveActionType === 'ARCHIVE' ? 'Archiving...' : 'Reactivating...')
                  : (archiveActionType === 'ARCHIVE' ? 'Confirm Archive' : 'Confirm Reactivation')}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

export default function DepartmentsPage() {
  return (
    <Suspense fallback={
      <main style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <p style={{ color: 'var(--text-secondary)' }}>Loading departments...</p>
      </main>
    }>
      <DepartmentsContent />
    </Suspense>
  );
}
