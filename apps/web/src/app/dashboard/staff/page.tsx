'use client';

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth, TenantWorkspace } from '@/context/auth-context';
import { apiFetch } from '@/lib/api-client';
import {
  Users,
  UserPlus,
  Shield,
  Search,
  School,
  MapPin,
  Calendar,
  AlertCircle,
  CheckCircle2,
  ArrowLeft,
  ChevronRight,
  ChevronLeft,
  Phone,
  Mail,
  Briefcase,
  Layers,
  ArrowRight,
  Filter,
  RefreshCw,
  Clock,
  Sparkles,
  ExternalLink,
  Check,
  FolderTree,
  Building2
} from 'lucide-react';

interface StaffProfileItem {
  id: string;
  tenantId: string;
  schoolId: string;
  primaryCampusId: string;
  userId?: string | null;
  hasLinkedAccount?: boolean;
  staffNumber: string;
  firstName: string;
  lastName: string;
  middleName?: string | null;
  gender: 'MALE' | 'FEMALE';
  dateOfBirth: string;
  joiningDate: string;
  phone?: string | null;
  email?: string | null;
  user?: {
    id: string;
    email: string;
    isActive: boolean;
  } | null;
  staffType: 'TEACHING' | 'NON_TEACHING' | 'ADMINISTRATIVE' | 'MANAGEMENT';
  status: 'ACTIVE' | 'ON_LEAVE' | 'SUSPENDED' | 'RESIGNED' | 'TERMINATED';
  currentCycle: number;
  exitDate?: string | null;
  designation?: string | null;
  departmentId?: string | null;
  department?: {
    id: string;
    name: string;
    code?: string | null;
    status: 'ACTIVE' | 'ARCHIVED';
  } | null;
  createdAt: string;
  updatedAt: string;
  primaryCampus?: {
    id: string;
    name: string;
    code: string;
  };
  campusAllocations?: Array<{
    id: string;
    campusId: string;
    roleTitle?: string | null;
    isPrimary: boolean;
    campus?: {
      id: string;
      name: string;
      code: string;
    };
  }>;
}

function StaffDirectoryContent() {
  const { user, workspaces, activeWorkspace, isLoading, isAuthenticated, canMutateSchoolData } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const querySchoolId = searchParams.get('schoolId');
  const queryDeptId = searchParams.get('departmentId');

  // School & Filter states
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>('');
  const [selectedCampusId, setSelectedCampusId] = useState<string>('');
  const [selectedDepartmentId, setSelectedDepartmentId] = useState<string>('');
  const [selectedStaffType, setSelectedStaffType] = useState<string>('');
  const [selectedStatus, setSelectedStatus] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');

  // Data states
  const [staffList, setStaffList] = useState<StaffProfileItem[]>([]);
  const [campuses, setCampuses] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [totalStaff, setTotalStaff] = useState(0);
  const [activeCount, setActiveCount] = useState(0);
  const [onLeaveCount, setOnLeaveCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(10);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [viewMode, setViewMode] = useState<'auto' | 'table' | 'cards'>('auto');

  // Registration Modal State
  const [isRegisterModalOpen, setIsRegisterModalOpen] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [gender, setGender] = useState<'MALE' | 'FEMALE'>('MALE');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [joiningDate, setJoiningDate] = useState(new Date().toISOString().split('T')[0]);
  const [primaryCampusId, setPrimaryCampusId] = useState('');
  const [staffType, setStaffType] = useState<'TEACHING' | 'NON_TEACHING' | 'ADMINISTRATIVE' | 'MANAGEMENT'>('TEACHING');
  const [designation, setDesignation] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');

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

  // Sync departmentId query parameter if present
  useEffect(() => {
    if (queryDeptId) {
      setSelectedDepartmentId(queryDeptId);
    }
  }, [queryDeptId]);

  // Derive active school
  useEffect(() => {
    if (querySchoolId) {
      setSelectedSchoolId(querySchoolId);
    } else if (activeWorkspace?.schoolId) {
      setSelectedSchoolId(activeWorkspace.schoolId);
      if (activeWorkspace.campusId) {
        setSelectedCampusId(activeWorkspace.campusId);
      }
    } else if (availableSchools.length > 0) {
      setSelectedSchoolId(availableSchools[0].id);
    }
  }, [querySchoolId, activeWorkspace, availableSchools]);

  // Load campuses for the selected school
  const loadCampuses = useCallback(async (schoolId: string) => {
    if (!schoolId) return;
    try {
      const res = await apiFetch<any[]>(`api/v1/academics/campuses?schoolId=${schoolId}`);
      if (res.data) {
        setCampuses(res.data);
        if (res.data.length > 0 && !primaryCampusId) {
          setPrimaryCampusId(res.data[0].id);
        }
      }
    } catch (err: any) {
      console.warn("Could not load campuses:", err.message);
    }
  }, [primaryCampusId]);

  // Load active departments for the selected school
  const loadDepartments = useCallback(async (schoolId: string) => {
    if (!schoolId) return;
    try {
      const res = await apiFetch<{ items: any[] }>(`api/v1/departments?schoolId=${schoolId}&limit=100&status=ACTIVE`);
      if (res.data?.items) {
        setDepartments(res.data.items);
      }
    } catch (err: any) {
      console.warn("Could not load departments:", err.message);
    }
  }, []);

  // Fetch staff directory
  const fetchStaff = useCallback(async () => {
    if (!selectedSchoolId) return;
    setLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams();
      params.set('schoolId', selectedSchoolId);
      params.set('page', String(page));
      params.set('limit', String(pageSize));

      if (debouncedSearch.trim()) params.set('q', debouncedSearch.trim());
      if (selectedCampusId) params.set('campusId', selectedCampusId);
      if (selectedDepartmentId) params.set('departmentId', selectedDepartmentId);
      if (selectedStaffType) params.set('staffType', selectedStaffType);
      if (selectedStatus) params.set('status', selectedStatus);

      const res = await apiFetch<{
        items: StaffProfileItem[];
        total: number;
        activeCount?: number;
        onLeaveCount?: number;
        page: number;
        pageSize: number;
        totalPages: number;
      }>(`api/v1/staff?${params.toString()}`);

      if (res.data) {
        setStaffList(res.data.items || []);
        setTotalStaff(res.data.total || 0);
        setActiveCount(res.data.activeCount ?? res.data.total ?? 0);
        setOnLeaveCount(res.data.onLeaveCount ?? 0);
        setTotalPages(res.data.totalPages || 1);
      }
    } catch (err: any) {
      setError(err.message || "Failed to load staff directory");
      setStaffList([]);
    } finally {
      setLoading(false);
    }
  }, [selectedSchoolId, debouncedSearch, selectedCampusId, selectedDepartmentId, selectedStaffType, selectedStatus, page, pageSize]);

  useEffect(() => {
    if (selectedSchoolId) {
      loadCampuses(selectedSchoolId);
      loadDepartments(selectedSchoolId);
      fetchStaff();
    }
  }, [selectedSchoolId, loadCampuses, loadDepartments, fetchStaff]);

  // Reset page when filters change
  const handleFilterChange = (setter: React.Dispatch<React.SetStateAction<string>>) => (e: React.ChangeEvent<HTMLSelectElement>) => {
    setter(e.target.value);
    setPage(1);
  };

  // Register staff handler
  const handleRegisterStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSchoolId) {
      setModalError("Please select an active school first");
      return;
    }
    if (!primaryCampusId) {
      setModalError("Please select a primary campus");
      return;
    }
    if (!dateOfBirth) {
      setModalError("Date of birth is mandatory");
      return;
    }

    // Statutory age pre-check: >= 18 on joining date
    const dobDate = new Date(dateOfBirth);
    const joinDate = new Date(joiningDate);
    const diffYears = (joinDate.getTime() - dobDate.getTime()) / (1000 * 60 * 60 * 24 * 365.25);
    if (diffYears < 18) {
      setModalError("Staff member must be at least 18 years old on their joining date");
      return;
    }

    setIsSubmitting(true);
    setModalError(null);

    try {
      const payload: any = {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        gender,
        dateOfBirth,
        joiningDate,
        primaryCampusId,
        staffType,
      };

      if (middleName.trim()) payload.middleName = middleName.trim();
      if (designation.trim()) payload.designation = designation.trim();
      if (departmentId.trim()) payload.departmentId = departmentId.trim();
      if (email.trim()) payload.email = email.trim();
      if (phone.trim()) payload.phone = phone.trim();

      const res = await apiFetch<StaffProfileItem>(`api/v1/staff?schoolId=${selectedSchoolId}`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      if (res.data) {
        setMessage(`Staff member registered successfully with Staff Number: ${res.data.staffNumber}`);
        setIsRegisterModalOpen(false);
        // Reset form
        setFirstName('');
        setLastName('');
        setMiddleName('');
        setDesignation('');
        setDepartmentId('');
        setEmail('');
        setPhone('');
        setDateOfBirth('');
        fetchStaff();
      }
    } catch (err: any) {
      setModalError(err.message || "Failed to register staff member");
    } finally {
      setIsSubmitting(false);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'ACTIVE':
        return <span style={{ padding: '3px 8px', borderRadius: '6px', fontSize: '0.75rem', fontWeight: 700, background: 'rgba(16, 185, 129, 0.15)', color: '#34D399', border: '1px solid rgba(16, 185, 129, 0.3)' }}>ACTIVE</span>;
      case 'ON_LEAVE':
        return <span style={{ padding: '3px 8px', borderRadius: '6px', fontSize: '0.75rem', fontWeight: 700, background: 'rgba(245, 158, 11, 0.15)', color: '#FBBF24', border: '1px solid rgba(245, 158, 11, 0.3)' }}>ON LEAVE</span>;
      case 'SUSPENDED':
        return <span style={{ padding: '3px 8px', borderRadius: '6px', fontSize: '0.75rem', fontWeight: 700, background: 'rgba(239, 68, 68, 0.15)', color: '#F87171', border: '1px solid rgba(239, 68, 68, 0.3)' }}>SUSPENDED</span>;
      case 'TERMINATED':
        return <span style={{ padding: '3px 8px', borderRadius: '6px', fontSize: '0.75rem', fontWeight: 700, background: 'rgba(148, 163, 184, 0.15)', color: '#94A3B8', border: '1px solid rgba(148, 163, 184, 0.3)' }}>TERMINATED</span>;
      case 'RESIGNED':
        return <span style={{ padding: '3px 8px', borderRadius: '6px', fontSize: '0.75rem', fontWeight: 700, background: 'rgba(100, 116, 139, 0.15)', color: '#CBD5E1', border: '1px solid rgba(100, 116, 139, 0.3)' }}>RESIGNED</span>;
      default:
        return <span>{status}</span>;
    }
  };

  const getTypeBadge = (type: string) => {
    switch (type) {
      case 'TEACHING':
        return <span style={{ padding: '2px 7px', borderRadius: '5px', fontSize: '0.72rem', background: 'rgba(20, 184, 166, 0.15)', color: '#5EEAD4', border: '1px solid rgba(20, 184, 166, 0.3)' }}>TEACHING</span>;
      case 'ADMINISTRATIVE':
        return <span style={{ padding: '2px 7px', borderRadius: '5px', fontSize: '0.72rem', background: 'rgba(59, 130, 246, 0.15)', color: '#93C5FD', border: '1px solid rgba(59, 130, 246, 0.3)' }}>ADMIN</span>;
      case 'MANAGEMENT':
        return <span style={{ padding: '2px 7px', borderRadius: '5px', fontSize: '0.72rem', background: 'rgba(168, 85, 247, 0.15)', color: '#D8B4FE', border: '1px solid rgba(168, 85, 247, 0.3)' }}>MANAGEMENT</span>;
      case 'NON_TEACHING':
        return <span style={{ padding: '2px 7px', borderRadius: '5px', fontSize: '0.72rem', background: 'rgba(107, 114, 128, 0.15)', color: '#D1D5DB', border: '1px solid rgba(107, 114, 128, 0.3)' }}>NON-TEACHING</span>;
      default:
        return <span>{type}</span>;
    }
  };

  return (
    <main className="staff-directory-page">
      {/* Stationary Page Controls */}
      <div className="staff-directory-controls">
        {/* Top Header */}
        <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.75rem', flexWrap: 'wrap', gap: '0.75rem', paddingRight: '6.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
            <button
              onClick={() => router.push('/dashboard')}
              className="btn-secondary"
              style={{ padding: '0.5rem 0.75rem', display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.85rem' }}
            >
              <ArrowLeft size={16} />
              <span>Dashboard</span>
            </button>
            <div style={{
              width: '44px',
              height: '44px',
              borderRadius: '12px',
              background: 'linear-gradient(135deg, rgba(217, 119, 6, 0.2) 0%, rgba(13, 148, 136, 0.2) 100%)',
              border: '1px solid rgba(245, 158, 11, 0.3)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0
            }}>
              <Briefcase size={22} color="#F59E0B" />
            </div>
            <div>
              <h1 style={{ fontSize: '1.5rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                Staff <span className="gold-gradient-text">Profiles & Allocations</span>
              </h1>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                Personnel Directory, Multi-Campus Allocations & Lifecycle Controls (Step 5C)
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            {canMutateSchoolData && (
              <button
                id="register-staff-btn"
                onClick={() => {
                  setModalError(null);
                  setIsRegisterModalOpen(true);
                }}
                className="btn-primary"
                style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.65rem 1.25rem', width: 'auto' }}
              >
                <UserPlus size={18} />
                <span>Register New Staff</span>
              </button>
            )}
          </div>
        </header>

        {/* Segmented Navigation Tab Switcher */}
        <div style={{ display: 'flex', gap: '0.5rem', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.5rem', flexWrap: 'wrap' }}>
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
            <Users size={16} />
            <span>Personnel Directory ({totalStaff})</span>
          </button>

          <Link
            href={`/dashboard/departments${selectedSchoolId ? `?schoolId=${selectedSchoolId}` : ''}`}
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
            <FolderTree size={16} />
            <span>Departments ({departments.length})</span>
          </Link>
        </div>

        {/* Notifications */}
        {message && (
          <div style={{
            background: 'rgba(16, 185, 129, 0.15)',
            border: '1px solid #10B981',
            padding: '0.85rem 1.25rem',
            borderRadius: '10px',
            color: '#34D399',
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem'
          }}>
            <CheckCircle2 size={18} />
            <span>{message}</span>
            <button onClick={() => setMessage(null)} style={{ marginLeft: 'auto', background: 'transparent', border: 'none', color: '#34D399', cursor: 'pointer', fontWeight: 700 }}>✕</button>
          </div>
        )}

        {error && (
          <div style={{
            background: 'rgba(239, 68, 68, 0.15)',
            border: '1px solid #EF4444',
            padding: '0.85rem 1.25rem',
            borderRadius: '10px',
            color: '#F87171',
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem'
          }}>
            <AlertCircle size={18} />
            <span>{error}</span>
            <button onClick={() => setError(null)} style={{ marginLeft: 'auto', background: 'transparent', border: 'none', color: '#F87171', cursor: 'pointer', fontWeight: 700 }}>✕</button>
          </div>
        )}

        {/* Controls & School Selector Bar */}
        <section className="glass-panel" style={{ padding: '1.25rem clamp(0.75rem, 3vw, 1.5rem)', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
            {/* School Selector */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 'min(100%, 280px)', flex: '1 1 240px' }}>
              <School size={18} color="var(--gold-glow)" />
              <label style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>School Scope:</label>
              <select
                id="school-scope-select"
                value={selectedSchoolId}
                onChange={(e) => {
                  setSelectedSchoolId(e.target.value);
                  setPage(1);
                }}
                style={{
                  background: 'var(--bg-input)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: '8px',
                  padding: '0.5rem 0.75rem',
                  fontSize: '0.9rem',
                  flex: 1,
                  minWidth: '160px'
                }}
              >
                {availableSchools.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </div>

            {/* Quick Stats Banner */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', fontSize: '0.85rem', color: 'var(--text-secondary)', flexWrap: 'wrap' }}>
              <span>Total Staff: <strong style={{ color: 'var(--text-primary)' }}>{totalStaff}</strong></span>
              <span>•</span>
              <span>Active: <strong style={{ color: '#34D399' }}>{activeCount}</strong></span>
              <span>•</span>
              <span>On Leave: <strong style={{ color: '#FBBF24' }}>{onLeaveCount}</strong></span>
            </div>
          </div>

          {/* Search & Filters Row */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '0.75rem', alignItems: 'center' }}>
            {/* Search Input */}
            <div style={{ position: 'relative' }}>
              <Search size={16} style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                id="staff-search-input"
                type="text"
                placeholder="Search by name or staff number..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                style={{
                  width: '100%',
                  background: 'var(--bg-input)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: '8px',
                  padding: '0.55rem 0.75rem 0.55rem 2.25rem',
                  fontSize: '0.85rem'
                }}
              />
            </div>

            {/* Campus Filter */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <MapPin size={16} color="var(--text-muted)" />
              <select
                id="filter-campus-select"
                value={selectedCampusId}
                onChange={handleFilterChange(setSelectedCampusId)}
                style={{
                  width: '100%',
                  background: 'var(--bg-input)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: '8px',
                  padding: '0.55rem 0.75rem',
                  fontSize: '0.85rem'
                }}
              >
                <option value="">All Campuses</option>
                {campuses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </select>
            </div>

            {/* Department Filter */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <FolderTree size={16} color="var(--text-muted)" />
              <select
                id="filter-department-select"
                value={selectedDepartmentId}
                onChange={handleFilterChange(setSelectedDepartmentId)}
                style={{
                  width: '100%',
                  background: 'var(--bg-input)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: '8px',
                  padding: '0.55rem 0.75rem',
                  fontSize: '0.85rem'
                }}
              >
                <option value="">All Departments</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} {d.code ? `(${d.code})` : ''}
                  </option>
                ))}
              </select>
            </div>

            {/* Staff Type Filter */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Briefcase size={16} color="var(--text-muted)" />
              <select
                id="filter-type-select"
                value={selectedStaffType}
                onChange={handleFilterChange(setSelectedStaffType)}
                style={{
                  width: '100%',
                  background: 'var(--bg-input)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: '8px',
                  padding: '0.55rem 0.75rem',
                  fontSize: '0.85rem'
                }}
              >
                <option value="">All Staff Types</option>
                <option value="TEACHING">Teaching</option>
                <option value="ADMINISTRATIVE">Administrative</option>
                <option value="MANAGEMENT">Management</option>
                <option value="NON_TEACHING">Non-Teaching</option>
              </select>
            </div>

            {/* Status Filter */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Filter size={16} color="var(--text-muted)" />
              <select
                id="filter-status-select"
                value={selectedStatus}
                onChange={handleFilterChange(setSelectedStatus)}
                style={{
                  width: '100%',
                  background: 'var(--bg-input)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: '8px',
                  padding: '0.55rem 0.75rem',
                  fontSize: '0.85rem'
                }}
              >
                <option value="">All Statuses</option>
                <option value="ACTIVE">Active</option>
                <option value="ON_LEAVE">On Leave</option>
                <option value="SUSPENDED">Suspended</option>
                <option value="RESIGNED">Resigned</option>
                <option value="TERMINATED">Terminated</option>
              </select>
            </div>
          </div>
        </section>
      </div>

      {/* Staff Directory Data Section (Independent Scroll Container) */}
      <section className="glass-panel staff-directory-data-section" data-view-mode={viewMode}>
        {loading ? (
          <div style={{ textAlign: 'center', padding: '3rem 0', color: 'var(--text-secondary)' }}>
            <RefreshCw size={28} className="animate-spin" style={{ margin: '0 auto 1rem', display: 'block', color: 'var(--gold-glow)' }} />
            <p>Loading staff personnel records...</p>
          </div>
        ) : staffList.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '3.5rem 1rem', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem' }}>
            <div style={{
              width: '56px',
              height: '56px',
              borderRadius: '50%',
              background: 'rgba(255, 255, 255, 0.05)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--text-muted)'
            }}>
              <Users size={28} />
            </div>
            <div>
              <h3 style={{ fontSize: '1.15rem', fontWeight: 700, marginBottom: '0.25rem' }}>No staff members found</h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', maxWidth: '420px' }}>
                {debouncedSearch || selectedCampusId || selectedStaffType || selectedStatus
                  ? "No staff match your current filter criteria. Try clearing filters or searching with a different keyword."
                  : "No staff profiles have been registered in this school yet. Click 'Register New Staff' above to create the first record."}
              </p>
            </div>
            {(debouncedSearch || selectedCampusId || selectedDepartmentId || selectedStaffType || selectedStatus) && (
              <button
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCampusId('');
                  setSelectedDepartmentId('');
                  setSelectedStaffType('');
                  setSelectedStatus('');
                  setPage(1);
                }}
                className="btn-secondary"
                style={{ fontSize: '0.85rem', padding: '0.5rem 1rem' }}
              >
                Clear Filters
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Data View Toolbar */}
            <div className="staff-data-toolbar">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-secondary)' }}>
                <span>Staff Records:</span>
                <strong style={{ color: 'var(--text-primary)' }}>{totalStaff} total</strong>
                <span>• Page {page} of {totalPages}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', background: 'var(--bg-input)', padding: '2px', borderRadius: '6px', border: '1px solid var(--border-subtle)' }}>
                <button
                  id="view-toggle-table"
                  type="button"
                  onClick={() => setViewMode('table')}
                  style={{
                    padding: '0.2rem 0.55rem',
                    fontSize: '0.72rem',
                    fontWeight: 600,
                    borderRadius: '4px',
                    border: 'none',
                    cursor: 'pointer',
                    background: viewMode === 'table' ? 'var(--teal-primary)' : 'transparent',
                    color: viewMode === 'table' ? '#FFFFFF' : 'var(--text-secondary)',
                    transition: 'all 0.15s ease'
                  }}
                  title="Table View (with sticky column headers & horizontal scrolling)"
                >
                  Table
                </button>
                <button
                  id="view-toggle-cards"
                  type="button"
                  onClick={() => setViewMode('cards')}
                  style={{
                    padding: '0.2rem 0.55rem',
                    fontSize: '0.72rem',
                    fontWeight: 600,
                    borderRadius: '4px',
                    border: 'none',
                    cursor: 'pointer',
                    background: viewMode === 'cards' ? 'var(--gold-primary)' : 'transparent',
                    color: viewMode === 'cards' ? '#070B14' : 'var(--text-secondary)',
                    transition: 'all 0.15s ease'
                  }}
                  title="Card View (purpose-built mobile cards with explicit field labels)"
                >
                  Cards
                </button>
                {viewMode !== 'auto' && (
                  <button
                    id="view-toggle-auto"
                    type="button"
                    onClick={() => setViewMode('auto')}
                    style={{
                      padding: '0.2rem 0.45rem',
                      fontSize: '0.68rem',
                      fontWeight: 600,
                      borderRadius: '4px',
                      border: 'none',
                      cursor: 'pointer',
                      background: 'transparent',
                      color: 'var(--text-muted)'
                    }}
                    title="Reset to Automatic Responsive View"
                  >
                    Auto
                  </button>
                )}
              </div>
            </div>

            {/* Desktop Table View */}
            <div className="desktop-table-container">
              <table className="staff-table">
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-secondary)', fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    <th style={{ width: '22%', minWidth: '190px', padding: '0.75rem 0.85rem' }}>Staff Member</th>
                    <th style={{ width: '10%', minWidth: '105px', padding: '0.75rem 0.85rem' }}>Staff ID</th>
                    <th style={{ width: '13%', minWidth: '125px', padding: '0.75rem 0.85rem' }}>Designation</th>
                    <th style={{ width: '13%', minWidth: '125px', padding: '0.75rem 0.85rem' }}>Department</th>
                    <th style={{ width: '10%', minWidth: '105px', padding: '0.75rem 0.85rem' }}>Type & Cycle</th>
                    <th style={{ width: '8%', minWidth: '95px', padding: '0.75rem 0.85rem' }}>Status</th>
                    <th style={{ width: '11%', minWidth: '115px', padding: '0.75rem 0.85rem' }}>Primary Campus</th>
                    <th style={{ width: '14%', minWidth: '145px', padding: '0.75rem 0.85rem' }}>Contact</th>
                    <th style={{ width: '8%', minWidth: '80px', padding: '0.75rem 0.85rem', textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {staffList.map((st) => (
                    <tr
                      key={st.id}
                      className="staff-table-row"
                    >
                      {/* Name, Avatar, & Primary Profile Navigation (No duplicate sub-buttons) */}
                      <td style={{ padding: '0.85rem', verticalAlign: 'middle' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                          <Link
                            href={`/dashboard/staff/${st.id}?schoolId=${selectedSchoolId}`}
                            style={{
                              width: '40px',
                              height: '40px',
                              borderRadius: '10px',
                              background: 'linear-gradient(135deg, rgba(13, 148, 136, 0.3) 0%, rgba(217, 119, 6, 0.25) 100%)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              color: 'var(--gold-glow)',
                              fontWeight: 700,
                              fontSize: '0.88rem',
                              textDecoration: 'none',
                              border: '1px solid rgba(245, 158, 11, 0.3)',
                              flexShrink: 0
                            }}
                            title={`View ${st.firstName} ${st.lastName}'s profile`}
                            aria-label={`View ${st.firstName} ${st.lastName}'s profile`}
                          >
                            {st.firstName[0]}{st.lastName[0]}
                          </Link>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', minWidth: 0 }}>
                            <Link
                              href={`/dashboard/staff/${st.id}?schoolId=${selectedSchoolId}`}
                              className="staff-name-link"
                              style={{
                                fontWeight: 700,
                                fontSize: '0.94rem',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.25rem',
                                wordBreak: 'break-word'
                              }}
                              title={`View ${st.firstName} ${st.lastName}'s profile`}
                              aria-label={`View ${st.firstName} ${st.lastName}'s profile`}
                            >
                              <span>{st.firstName} {st.middleName ? `${st.middleName} ` : ''}{st.lastName}</span>
                              <ChevronRight size={14} color="var(--teal-accent)" style={{ flexShrink: 0 }} />
                            </Link>
                            <p style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>
                              {st.gender} • Joined {new Date(st.joiningDate).toLocaleDateString()}
                            </p>
                          </div>
                        </div>
                      </td>

                      {/* Staff Number Badge */}
                      <td style={{ padding: '0.85rem', verticalAlign: 'middle' }}>
                        <span style={{
                          fontFamily: 'monospace',
                          fontWeight: 700,
                          fontSize: '0.85rem',
                          color: 'var(--gold-glow)',
                          background: 'rgba(217, 119, 6, 0.1)',
                          padding: '3px 8px',
                          borderRadius: '6px',
                          border: '1px solid rgba(217, 119, 6, 0.25)',
                          whiteSpace: 'nowrap'
                        }}>
                          {st.staffNumber}
                        </span>
                      </td>

                      {/* Designation */}
                      <td style={{ padding: '0.85rem', fontSize: '0.85rem', color: 'var(--text-primary)', verticalAlign: 'middle' }}>
                        {st.designation ? (
                          <span style={{ fontWeight: 600, wordBreak: 'break-word' }}>{st.designation}</span>
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>—</span>
                        )}
                      </td>

                      {/* Department */}
                      <td style={{ padding: '0.85rem', fontSize: '0.85rem', verticalAlign: 'middle' }}>
                        {st.department ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                            <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{st.department.name}</span>
                            {st.department.status === 'ARCHIVED' && (
                              <span style={{
                                fontSize: '0.68rem',
                                padding: '1px 5px',
                                borderRadius: '4px',
                                background: 'rgba(245, 158, 11, 0.15)',
                                color: 'var(--gold-glow)',
                                border: '1px solid rgba(245, 158, 11, 0.3)',
                                whiteSpace: 'nowrap'
                              }}>
                                Archived
                              </span>
                            )}
                          </div>
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>—</span>
                        )}
                      </td>

                      {/* Type & Cycle Combined */}
                      <td style={{ padding: '0.85rem', verticalAlign: 'middle' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                          <div>{getTypeBadge(st.staffType)}</div>
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: '0.25rem', whiteSpace: 'nowrap' }}>
                            <Clock size={11} color="var(--gold-glow)" />
                            Cycle {st.currentCycle}
                          </span>
                        </div>
                      </td>

                      {/* Status Badge */}
                      <td style={{ padding: '0.85rem', verticalAlign: 'middle' }}>
                        {getStatusBadge(st.status)}
                      </td>

                      {/* Primary Campus */}
                      <td style={{ padding: '0.85rem', verticalAlign: 'middle' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: 'var(--text-primary)', fontSize: '0.85rem', flexWrap: 'wrap' }}>
                          <MapPin size={14} color="var(--teal-accent)" style={{ flexShrink: 0 }} />
                          <span>{st.primaryCampus?.name || 'Assigned Campus'}</span>
                          {st.campusAllocations && st.campusAllocations.length > 1 && (
                            <span style={{ fontSize: '0.7rem', padding: '1px 5px', borderRadius: '4px', background: 'rgba(255,255,255,0.08)', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                              +{st.campusAllocations.length - 1} more
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Contact — Accessible Disclosures with mailto/tel protocols */}
                      <td style={{ padding: '0.85rem', verticalAlign: 'middle' }}>
                        <div style={{ fontSize: '0.8rem', display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                          {st.email ? (
                            <a
                              href={`mailto:${st.email}`}
                              className="contact-link"
                              title={`Email: ${st.email}`}
                              aria-label={`Email ${st.email}`}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                                maxWidth: '160px',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap'
                              }}
                            >
                              <Mail size={12} style={{ flexShrink: 0 }} />
                              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{st.email}</span>
                            </a>
                          ) : null}
                          {st.phone ? (
                            <a
                              href={`tel:${st.phone}`}
                              className="contact-link"
                              title={`Phone: ${st.phone}`}
                              aria-label={`Phone ${st.phone}`}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                                maxWidth: '160px',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap'
                              }}
                            >
                              <Phone size={12} style={{ flexShrink: 0 }} />
                              <span>{st.phone}</span>
                            </a>
                          ) : null}
                          {!st.email && !st.phone && <span style={{ color: 'var(--text-muted)' }}>—</span>}
                        </div>
                      </td>

                      {/* Actions Column — Invite (when unlinked) + Edit */}
                      <td style={{ padding: '0.85rem', textAlign: 'right', verticalAlign: 'middle' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', justifyContent: 'flex-end' }}>
                          {(!(st.hasLinkedAccount ?? Boolean(st.userId)) || st.user?.isActive !== true) && (
                            <Link
                              id={`invite-staff-${st.id}`}
                              href={`/dashboard/staff/${st.id}?schoolId=${selectedSchoolId}&invite=true`}
                              className="btn-secondary"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                                fontSize: '0.78rem',
                                padding: '0.38rem 0.65rem',
                                width: 'auto',
                                borderRadius: '6px',
                                textDecoration: 'none',
                                borderColor: 'rgba(6, 182, 212, 0.45)',
                                color: '#67E8F9',
                              }}
                              title={`Send Portal Activation Invitation to ${st.firstName} ${st.lastName}`}
                              aria-label={`Invite ${st.firstName} ${st.lastName}`}
                            >
                              <Mail size={12} />
                              <span>Invite</span>
                            </Link>
                          )}
                          <Link
                            id={`edit-staff-${st.id}`}
                            href={`/dashboard/staff/${st.id}?schoolId=${selectedSchoolId}&edit=true`}
                            className="btn-primary"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.35rem',
                              fontSize: '0.78rem',
                              padding: '0.38rem 0.65rem',
                              width: 'auto',
                              borderRadius: '6px',
                              textDecoration: 'none'
                            }}
                            title={`Edit ${st.firstName} ${st.lastName}'s Profile`}
                            aria-label={`Edit ${st.firstName} ${st.lastName}'s profile`}
                          >
                            <Briefcase size={12} />
                            <span>Edit</span>
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards View (<= 768px) */}
            <div className="mobile-cards-container">
              {staffList.map((st) => (
                <div key={st.id} className="mobile-record-card">
                  {/* Card Header: Name, Avatar, and Status */}
                  <div className="mobile-card-header">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0 }}>
                      <Link
                        href={`/dashboard/staff/${st.id}?schoolId=${selectedSchoolId}`}
                        style={{
                          width: '42px',
                          height: '42px',
                          borderRadius: '10px',
                          background: 'linear-gradient(135deg, rgba(13, 148, 136, 0.3) 0%, rgba(217, 119, 6, 0.25) 100%)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: 'var(--gold-glow)',
                          fontWeight: 700,
                          fontSize: '0.9rem',
                          textDecoration: 'none',
                          border: '1px solid rgba(245, 158, 11, 0.3)',
                          flexShrink: 0
                        }}
                        title={`View ${st.firstName} ${st.lastName}'s profile`}
                        aria-label={`View ${st.firstName} ${st.lastName}'s profile`}
                      >
                        {st.firstName[0]}{st.lastName[0]}
                      </Link>
                      <div style={{ minWidth: 0 }}>
                        <Link
                          href={`/dashboard/staff/${st.id}?schoolId=${selectedSchoolId}`}
                          className="staff-name-link"
                          style={{ fontWeight: 700, fontSize: '0.96rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem', wordBreak: 'break-word' }}
                          title={`View ${st.firstName} ${st.lastName}'s profile`}
                          aria-label={`View ${st.firstName} ${st.lastName}'s profile`}
                        >
                          <span>{st.firstName} {st.middleName ? `${st.middleName} ` : ''}{st.lastName}</span>
                          <ChevronRight size={14} color="var(--teal-accent)" style={{ flexShrink: 0 }} />
                        </Link>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.2rem', flexWrap: 'wrap' }}>
                          <span style={{
                            fontFamily: 'monospace',
                            fontWeight: 700,
                            fontSize: '0.75rem',
                            color: 'var(--gold-glow)',
                            background: 'rgba(217, 119, 6, 0.1)',
                            padding: '1px 6px',
                            borderRadius: '4px',
                            border: '1px solid rgba(217, 119, 6, 0.25)',
                            whiteSpace: 'nowrap'
                          }}>
                            {st.staffNumber}
                          </span>
                          {st.designation && (
                            <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', wordBreak: 'break-word' }}>
                              {st.designation}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div style={{ flexShrink: 0 }}>{getStatusBadge(st.status)}</div>
                  </div>

                  {/* Card Body Grid */}
                  <div className="mobile-card-grid">
                    <div>
                      <span style={{ color: 'var(--text-secondary)', display: 'block', fontSize: '0.72rem' }}>Department</span>
                      {st.department ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                          <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{st.department.name}</span>
                          {st.department.status === 'ARCHIVED' && (
                            <span style={{
                              fontSize: '0.65rem',
                              padding: '1px 4px',
                              borderRadius: '4px',
                              background: 'rgba(245, 158, 11, 0.15)',
                              color: 'var(--gold-glow)',
                              border: '1px solid rgba(245, 158, 11, 0.3)',
                              whiteSpace: 'nowrap'
                            }}>
                              Archived
                            </span>
                          )}
                        </div>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>Not Assigned</span>
                      )}
                    </div>

                    <div>
                      <span style={{ color: 'var(--text-secondary)', display: 'block', fontSize: '0.72rem' }}>Staff Type</span>
                      {getTypeBadge(st.staffType)}
                    </div>

                    <div>
                      <span style={{ color: 'var(--text-secondary)', display: 'block', fontSize: '0.72rem' }}>Primary Campus</span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', color: 'var(--text-primary)', flexWrap: 'wrap' }}>
                        <MapPin size={13} color="var(--teal-accent)" style={{ flexShrink: 0 }} />
                        <span>{st.primaryCampus?.name || 'Assigned Campus'}</span>
                        {st.campusAllocations && st.campusAllocations.length > 1 && (
                          <span style={{ fontSize: '0.68rem', padding: '1px 4px', borderRadius: '4px', background: 'rgba(255,255,255,0.08)', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                            +{st.campusAllocations.length - 1}
                          </span>
                        )}
                      </div>
                    </div>

                    <div>
                      <span style={{ color: 'var(--text-secondary)', display: 'block', fontSize: '0.72rem' }}>Cycle & Joining</span>
                      <span style={{ color: 'var(--text-primary)' }}>
                        Cycle {st.currentCycle} • {new Date(st.joiningDate).toLocaleDateString()}
                      </span>
                    </div>

                    {(st.email || st.phone) && (
                      <div style={{ gridColumn: 'span 2' }}>
                        <span style={{ color: 'var(--text-secondary)', display: 'block', fontSize: '0.72rem' }}>Contact</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', marginTop: '0.25rem' }}>
                          {st.email && (
                            <a
                              href={`mailto:${st.email}`}
                              className="contact-link"
                              title={`Email: ${st.email}`}
                              aria-label={`Email ${st.email}`}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                                color: 'var(--text-secondary)',
                                fontSize: '0.78rem',
                                wordBreak: 'break-all'
                              }}
                            >
                              <Mail size={12} style={{ flexShrink: 0 }} />
                              <span>{st.email}</span>
                            </a>
                          )}
                          {st.phone && (
                            <a
                              href={`tel:${st.phone}`}
                              className="contact-link"
                              title={`Phone: ${st.phone}`}
                              aria-label={`Phone ${st.phone}`}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                                color: 'var(--text-secondary)',
                                fontSize: '0.78rem',
                                whiteSpace: 'nowrap'
                              }}
                            >
                              <Phone size={12} style={{ flexShrink: 0 }} />
                              <span>{st.phone}</span>
                            </a>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Mobile Card Actions (Invite + Edit) */}
                  <div className="mobile-card-actions" style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    {(!(st.hasLinkedAccount ?? Boolean(st.userId)) || st.user?.isActive !== true) && (
                      <Link
                        id={`mobile-invite-staff-${st.id}`}
                        href={`/dashboard/staff/${st.id}?schoolId=${selectedSchoolId}&invite=true`}
                        className="btn-secondary"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '0.4rem',
                          fontSize: '0.85rem',
                          fontWeight: 600,
                          padding: '0.65rem 1rem',
                          minHeight: '42px',
                          flex: '1 1 0',
                          borderRadius: '8px',
                          textDecoration: 'none',
                          borderColor: 'rgba(6, 182, 212, 0.45)',
                          color: '#67E8F9',
                        }}
                        title={`Send Portal Activation Invitation to ${st.firstName} ${st.lastName}`}
                        aria-label={`Invite ${st.firstName} ${st.lastName}`}
                      >
                        <Mail size={15} />
                        <span>Invite</span>
                      </Link>
                    )}
                    <Link
                      id={`mobile-edit-staff-${st.id}`}
                      href={`/dashboard/staff/${st.id}?schoolId=${selectedSchoolId}&edit=true`}
                      className="btn-primary"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '0.4rem',
                        fontSize: '0.85rem',
                        fontWeight: 600,
                        padding: '0.65rem 1rem',
                        minHeight: '42px',
                        flex: '1 1 0',
                        borderRadius: '8px',
                        textDecoration: 'none'
                      }}
                      title={`Edit ${st.firstName} ${st.lastName}'s Profile`}
                      aria-label={`Edit ${st.firstName} ${st.lastName}'s profile`}
                    >
                      <Briefcase size={15} />
                      <span>Edit Staff Profile</span>
                    </Link>
                  </div>
                </div>
              ))}
            </div>

            {/* Pagination Controls */}
            <div className="staff-pagination-bar">
              <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                Showing {(page - 1) * pageSize + 1} to {Math.min(page * pageSize, totalStaff)} of {totalStaff} entries
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <button
                  id="pagination-prev"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="btn-secondary"
                  style={{ padding: '0.4rem 0.75rem', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}
                >
                  <ChevronLeft size={14} />
                  <span>Previous</span>
                </button>

                <span style={{ fontSize: '0.85rem', padding: '0 0.5rem', color: 'var(--text-primary)' }}>
                  Page {page} of {totalPages}
                </span>

                <button
                  id="pagination-next"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="btn-secondary"
                  style={{ padding: '0.4rem 0.75rem', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}
                >
                  <span>Next</span>
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          </>
        )}
      </section>

      {/* Staff Registration Modal */}
      {isRegisterModalOpen && (
        <div className="modal-overlay">
          <div className="glass-panel modal-dialog" style={{ maxWidth: '640px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <UserPlus size={22} color="var(--gold-glow)" />
                <h3 style={{ fontSize: '1.25rem', fontWeight: 700 }}>Register Staff Member</h3>
              </div>
              <button
                onClick={() => setIsRegisterModalOpen(false)}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '1.2rem' }}
              >
                ✕
              </button>
            </div>

            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Creates an employment profile with monotonic sequential numbering and initializes employment cycle 1.
            </p>

            {modalError && (
              <div style={{
                background: 'rgba(239, 68, 68, 0.15)',
                border: '1px solid #EF4444',
                padding: '0.75rem 1rem',
                borderRadius: '8px',
                color: '#F87171',
                fontSize: '0.85rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem'
              }}>
                <AlertCircle size={16} />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleRegisterStaff} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {/* Name Row */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem' }}>
                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)' }}>First Name *</label>
                  <input
                    id="reg-first-name"
                    required
                    type="text"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    placeholder="e.g. Adebayo"
                    style={{ width: '100%', padding: '0.6rem 0.75rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', marginTop: '0.25rem' }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Last Name *</label>
                  <input
                    id="reg-last-name"
                    required
                    type="text"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder="e.g. Ogunlesi"
                    style={{ width: '100%', padding: '0.6rem 0.75rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', marginTop: '0.25rem' }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Middle Name</label>
                  <input
                    id="reg-middle-name"
                    type="text"
                    value={middleName}
                    onChange={(e) => setMiddleName(e.target.value)}
                    placeholder="e.g. Chukwu"
                    style={{ width: '100%', padding: '0.6rem 0.75rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', marginTop: '0.25rem' }}
                  />
                </div>
              </div>

              {/* Gender & Dates Row */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem' }}>
                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Gender *</label>
                  <select
                    id="reg-gender"
                    value={gender}
                    onChange={(e) => setGender(e.target.value as 'MALE' | 'FEMALE')}
                    style={{ width: '100%', padding: '0.6rem 0.75rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', marginTop: '0.25rem' }}
                  >
                    <option value="MALE">Male</option>
                    <option value="FEMALE">Female</option>
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Date of Birth * (Age &gt;= 18)</label>
                  <input
                    id="reg-dob"
                    required
                    type="date"
                    value={dateOfBirth}
                    onChange={(e) => setDateOfBirth(e.target.value)}
                    style={{ width: '100%', padding: '0.6rem 0.75rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', marginTop: '0.25rem' }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Joining Date *</label>
                  <input
                    id="reg-joining-date"
                    required
                    type="date"
                    value={joiningDate}
                    onChange={(e) => setJoiningDate(e.target.value)}
                    style={{ width: '100%', padding: '0.6rem 0.75rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', marginTop: '0.25rem' }}
                  />
                </div>
              </div>

              {/* Campus & Staff Type Row */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Primary Campus Allocation *</label>
                  <select
                    id="reg-primary-campus"
                    required
                    value={primaryCampusId}
                    onChange={(e) => setPrimaryCampusId(e.target.value)}
                    style={{ width: '100%', padding: '0.6rem 0.75rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', marginTop: '0.25rem' }}
                  >
                    <option value="">Select Primary Campus...</option>
                    {campuses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Staff Type *</label>
                  <select
                    id="reg-staff-type"
                    value={staffType}
                    onChange={(e) => setStaffType(e.target.value as any)}
                    style={{ width: '100%', padding: '0.6rem 0.75rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', marginTop: '0.25rem' }}
                  >
                    <option value="TEACHING">Teaching Staff</option>
                    <option value="ADMINISTRATIVE">Administrative Staff</option>
                    <option value="MANAGEMENT">School Management</option>
                    <option value="NON_TEACHING">Non-Teaching / Facility Staff</option>
                  </select>
                </div>
              </div>

              {/* Department & Designation Row */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Organizational Department</label>
                  <select
                    id="reg-department"
                    value={departmentId}
                    onChange={(e) => setDepartmentId(e.target.value)}
                    style={{ width: '100%', padding: '0.6rem 0.75rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', marginTop: '0.25rem' }}
                  >
                    <option value="">No Department / General</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} {d.code ? `(${d.code})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Job Designation</label>
                  <input
                    id="reg-designation"
                    type="text"
                    value={designation}
                    onChange={(e) => setDesignation(e.target.value)}
                    placeholder="e.g. Head of Department, Senior Teacher..."
                    style={{ width: '100%', padding: '0.6rem 0.75rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', marginTop: '0.25rem' }}
                  />
                </div>
              </div>

              {/* Contact Row */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Official Email</label>
                  <input
                    id="reg-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="e.g. adebayo.o@school.ng"
                    style={{ width: '100%', padding: '0.6rem 0.75rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', marginTop: '0.25rem' }}
                  />
                </div>

                <div>
                  <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Contact Phone</label>
                  <input
                    id="reg-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="e.g. +234 803 123 4567"
                    style={{ width: '100%', padding: '0.6rem 0.75rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', marginTop: '0.25rem' }}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1rem' }}>
                <button
                  type="button"
                  onClick={() => setIsRegisterModalOpen(false)}
                  className="btn-secondary"
                  style={{ width: 'auto', padding: '0.65rem 1.25rem' }}
                >
                  Cancel
                </button>
                <button
                  id="submit-register-btn"
                  type="submit"
                  disabled={isSubmitting}
                  className="btn-primary"
                  style={{ width: 'auto', padding: '0.65rem 1.5rem' }}
                >
                  {isSubmitting ? 'Registering...' : 'Complete Registration'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}

export default function StaffDirectoryPage() {
  return (
    <Suspense fallback={<div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>Loading Staff Portal...</div>}>
      <StaffDirectoryContent />
    </Suspense>
  );
}
