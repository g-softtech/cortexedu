'use client';

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth, TenantWorkspace } from '@/context/auth-context';
import { apiFetch } from '@/lib/api-client';
import {
  GraduationCap,
  Plus,
  Search,
  Filter,
  ArrowLeft,
  ChevronRight,
  ChevronLeft,
  AlertCircle,
  CheckCircle2,
  Building2,
  Calendar,
  Layers,
  BookOpen,
  UserCheck,
  AlertTriangle,
  RotateCcw,
  PowerOff,
  Edit2,
  X,
  RefreshCw,
  School,
  Sparkles,
  Info,
  Loader2
} from 'lucide-react';
import { GradebookScoreMatrix } from '@/components/gradebook/GradebookScoreMatrix';

interface TermItem {
  id: string;
  name: string;
  isCurrent: boolean;
}

interface AcademicYearItem {
  id: string;
  name: string;
  code: string;
  isCurrent: boolean;
  status: string;
  terms?: TermItem[];
}

interface SubjectItem {
  id: string;
  name: string;
  code: string;
  status: string;
}

interface ClassArmItem {
  id: string;
  name: string;
  code: string;
  campusId?: string | null;
  campus?: { id: string; name: string; code: string } | null;
}

interface ClassItem {
  id: string;
  name: string;
  code: string;
  arms: ClassArmItem[];
}

interface StaffProfileItem {
  id: string;
  firstName: string;
  lastName: string;
  staffNumber: string;
  primaryCampusId: string;
  primaryCampus?: { id: string; name: string; code: string } | null;
  campusAllocations?: Array<{ campusId: string; campus?: { id: string; name: string } }>;
  status: string;
  staffType: string;
}

interface TeacherAssignmentItem {
  id: string;
  tenantId: string;
  schoolId: string;
  academicYearId: string;
  staffProfileId: string;
  subjectId: string;
  classId: string;
  classArmId?: string | null;
  role: 'PRIMARY' | 'CO_TEACHER' | 'ASSISTANT';
  status: 'ACTIVE' | 'INACTIVE';
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
  academicYear?: AcademicYearItem;
  subject?: SubjectItem;
  class?: ClassItem;
  classArm?: ClassArmItem | null;
  staffProfile?: StaffProfileItem;
  campusAllocationMismatch?: boolean;
}

function TeacherAssignmentsContent() {
  const { user, activeWorkspace, workspaces, isLoading, isAuthenticated } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const querySchoolId = searchParams.get('schoolId');

  const roles = user?.roles || [];
  const isAdmin = user?.platformRole === 'SUPER_ADMIN' || roles.includes('TENANT_ADMIN') || roles.includes('SCHOOL_ADMIN');
  const isTeacher = roles.includes('TEACHER');
  const isTeacherOnly = isTeacher && !isAdmin;

  // School & Core Filters
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>('');
  const [campuses, setCampuses] = useState<Array<{ id: string; name: string; code: string }>>([]);
  const [selectedCampusId, setSelectedCampusId] = useState<string>('ALL');
  const [academicYears, setAcademicYears] = useState<AcademicYearItem[]>([]);
  const [selectedYearId, setSelectedYearId] = useState<string>('');
  const [selectedStatus, setSelectedStatus] = useState<string>('ACTIVE');
  const [selectedRole, setSelectedRole] = useState<string>('ALL');
  const [selectedSubjectFilter, setSelectedSubjectFilter] = useState<string>('ALL');
  const [selectedClassFilter, setSelectedClassFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');

  // Sync workspace campus on load or workspace switch
  useEffect(() => {
    if (activeWorkspace?.campusId) {
      setSelectedCampusId(activeWorkspace.campusId);
    } else {
      setSelectedCampusId('ALL');
    }
  }, [activeWorkspace?.campusId]);
 
  // Redirect unauthenticated visitors to login
  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.push('/login');
    }
  }, [isLoading, isAuthenticated, router]);

  // Mode: Admin vs Teacher Self-Service
  const [isMyAssignmentsMode, setIsMyAssignmentsMode] = useState<boolean>(isTeacherOnly);

  useEffect(() => {
    if (isTeacherOnly) {
      setIsMyAssignmentsMode(true);
    }
  }, [isTeacherOnly]);

  // Data states
  const [assignments, setAssignments] = useState<TeacherAssignmentItem[]>([]);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [staffList, setStaffList] = useState<StaffProfileItem[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(10);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Create Modal State
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [createYearId, setCreateYearId] = useState('');
  const [createSubjectId, setCreateSubjectId] = useState('');
  const [createClassId, setCreateClassId] = useState('');
  const [createArmId, setCreateArmId] = useState(''); // '' or 'CLASS_WIDE'
  const [createStaffId, setCreateStaffId] = useState('');
  const [createRole, setCreateRole] = useState<'PRIMARY' | 'CO_TEACHER' | 'ASSISTANT'>('PRIMARY');
  const [createNotes, setCreateNotes] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);

  // Edit Modal State
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editingAssignment, setEditingAssignment] = useState<TeacherAssignmentItem | null>(null);
  const [editRole, setEditRole] = useState<'PRIMARY' | 'CO_TEACHER' | 'ASSISTANT'>('PRIMARY');
  const [editNotes, setEditNotes] = useState('');
  const [editError, setEditError] = useState<string | null>(null);

  // Deactivate / Reactivate Modal
  const [isStatusModalOpen, setIsStatusModalOpen] = useState(false);
  const [targetAssignment, setTargetAssignment] = useState<TeacherAssignmentItem | null>(null);
  const [statusAction, setStatusAction] = useState<'DEACTIVATE' | 'REACTIVATE'>('DEACTIVATE');
  const [statusModalError, setStatusModalError] = useState<string | null>(null);

  // Gradebook Modal State
  const [activeGradebookAssignment, setActiveGradebookAssignment] = useState<TeacherAssignmentItem | null>(null);
  const [gradebookTermId, setGradebookTermId] = useState<string>('');

  // Discover available schools for current user
  const availableSchools = React.useMemo(() => {
    const list: { id: string; name: string; code: string }[] = [];
    if (user?.schoolId) {
      list.push({
        id: user.schoolId,
        name: user.schoolName || 'Academic School A',
        code: (user as any).schoolCode || 'ACAD-A',
      });
    }
    if (activeWorkspace?.schoolId && !list.some((item) => item.id === activeWorkspace.schoolId)) {
      list.push({
        id: activeWorkspace.schoolId,
        name: activeWorkspace.schoolName || 'Academic School A',
        code: activeWorkspace.schoolCode || 'ACAD-A',
      });
    }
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
  }, [workspaces, user, activeWorkspace]);

  // Sync initial school selection
  useEffect(() => {
    if (availableSchools.length > 0 && !selectedSchoolId) {
      if (querySchoolId && availableSchools.some((s) => s.id === querySchoolId)) {
        setSelectedSchoolId(querySchoolId);
      } else {
        setSelectedSchoolId(availableSchools[0].id);
      }
    } else if (user?.schoolId && !selectedSchoolId) {
      setSelectedSchoolId(user.schoolId);
    }
  }, [availableSchools, querySchoolId, selectedSchoolId, user?.schoolId]);

  // Debounce search query
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Load Metadata (Academic Years, Subjects, Classes, Staff) when school changes
  useEffect(() => {
    if (!selectedSchoolId) return;

    let mounted = true;
    async function loadSchoolMetadata() {
      try {
        // Fetch Academic Years
        const yearsRes = await apiFetch(`/api/v1/academics/years?schoolId=${selectedSchoolId}`);
        if (mounted && yearsRes.success && Array.isArray(yearsRes.data)) {
          setAcademicYears(yearsRes.data);
          const current = yearsRes.data.find((y: any) => y.isCurrent);
          if (current) {
            setSelectedYearId(current.id);
            setCreateYearId(current.id);
          } else if (yearsRes.data.length > 0) {
            setSelectedYearId(yearsRes.data[0].id);
            setCreateYearId(yearsRes.data[0].id);
          }
        }

        // Fetch Active Subjects (Administrators only)
        if (isAdmin) {
          const subjectsRes = await apiFetch(`/api/v1/subjects?schoolId=${selectedSchoolId}&status=ACTIVE&limit=100`);
          if (mounted && subjectsRes.success && subjectsRes.data?.items) {
            setSubjects(subjectsRes.data.items);
          }
        }

        // Fetch Campuses
        const campusesRes = await apiFetch(`/api/v1/academics/campuses?schoolId=${selectedSchoolId}`);
        if (mounted && campusesRes.success && Array.isArray(campusesRes.data)) {
          setCampuses(campusesRes.data);
        }

        // Fetch Classes & Arms
        const classesRes = await apiFetch(`/api/v1/academics/classes?schoolId=${selectedSchoolId}&status=ACTIVE`);
        if (mounted && classesRes.success && Array.isArray(classesRes.data)) {
          setClasses(classesRes.data);
        }

        // Fetch Active Teaching Staff (Administrators only)
        if (isAdmin) {
          const staffRes = await apiFetch(`/api/v1/staff?schoolId=${selectedSchoolId}&staffType=TEACHING&status=ACTIVE&limit=100`);
          if (mounted && staffRes.success && staffRes.data?.items) {
            setStaffList(staffRes.data.items);
          }
        }
      } catch (err: any) {
        console.error('Failed to load metadata:', err);
      }
    }

    loadSchoolMetadata();
    return () => { mounted = false; };
  }, [selectedSchoolId]);

  // Fetch Assignments
  const fetchAssignments = useCallback(async () => {
    if (!selectedSchoolId) return;

    setLoading(true);
    setError(null);
    try {
      if (isMyAssignmentsMode) {
        const queryParams = new URLSearchParams({ schoolId: selectedSchoolId });
        if (selectedYearId) queryParams.append('academicYearId', selectedYearId);

        const res = await apiFetch(`/api/v1/teacher-assignments/my-assignments?${queryParams.toString()}`);
        if (res.success && res.data) {
          setAssignments(res.data.items || []);
          setTotalItems((res.data.items || []).length);
          setTotalPages(1);
        } else {
          setError(res.message || 'Failed to fetch personal assignments');
        }
      } else {
        const queryParams = new URLSearchParams({
          schoolId: selectedSchoolId,
          page: String(page),
          limit: String(pageSize),
        });

        if (selectedYearId) queryParams.append('academicYearId', selectedYearId);
        if (selectedCampusId !== 'ALL') queryParams.append('campusId', selectedCampusId);
        if (selectedStatus !== 'ALL') queryParams.append('status', selectedStatus);
        if (selectedRole !== 'ALL') queryParams.append('role', selectedRole);
        if (selectedSubjectFilter !== 'ALL') queryParams.append('subjectId', selectedSubjectFilter);
        if (selectedClassFilter !== 'ALL') queryParams.append('classId', selectedClassFilter);

        const res = await apiFetch(`/api/v1/teacher-assignments?${queryParams.toString()}`);
        if (res.success && res.data) {
          setAssignments(res.data.items || []);
          setTotalItems(res.data.total || 0);
          setTotalPages(res.data.totalPages || 1);
        } else {
          setError(res.message || 'Failed to load teacher assignments');
        }
      }
    } catch (err: any) {
      setError(err.message || 'Error communicating with server');
    } finally {
      setLoading(false);
    }
  }, [selectedSchoolId, selectedCampusId, selectedYearId, selectedStatus, selectedRole, selectedSubjectFilter, selectedClassFilter, page, pageSize, isMyAssignmentsMode]);

  useEffect(() => {
    fetchAssignments();
  }, [fetchAssignments]);

  // Client-side filtering (by role, subject, class, status, and search query)
  const filteredAssignments = React.useMemo(() => {
    let list = assignments;

    if (selectedRole !== 'ALL') {
      list = list.filter((a) => a.role === selectedRole);
    }

    if (selectedSubjectFilter !== 'ALL') {
      list = list.filter((a) => a.subjectId === selectedSubjectFilter);
    }

    if (selectedClassFilter !== 'ALL') {
      list = list.filter((a) => a.classId === selectedClassFilter);
    }

    if (selectedStatus !== 'ALL') {
      list = list.filter((a) => a.status === selectedStatus);
    }

    if (debouncedSearch.trim()) {
      const q = debouncedSearch.toLowerCase();
      list = list.filter((a) => {
        const teacherName = a.staffProfile ? `${a.staffProfile.firstName} ${a.staffProfile.lastName}`.toLowerCase() : '';
        const staffNo = a.staffProfile?.staffNumber?.toLowerCase() || '';
        const subjName = a.subject?.name?.toLowerCase() || '';
        const subjCode = a.subject?.code?.toLowerCase() || '';
        const className = a.class?.name?.toLowerCase() || '';
        const armName = a.classArm?.name?.toLowerCase() || '';
        return (
          teacherName.includes(q) ||
          staffNo.includes(q) ||
          subjName.includes(q) ||
          subjCode.includes(q) ||
          className.includes(q) ||
          armName.includes(q)
        );
      });
    }

    return list;
  }, [assignments, debouncedSearch, selectedRole, selectedSubjectFilter, selectedClassFilter, selectedStatus]);

  // Selected Class Arms helper for Create Modal
  const currentClassArms = React.useMemo(() => {
    if (!createClassId) return [];
    const found = classes.find((c) => c.id === createClassId);
    if (!found) return [];
    if (selectedCampusId !== 'ALL') {
      // If a specific campus filter is active, only show arms belonging to that campus (or unassigned arms)
      return found.arms.filter((a) => !a.campusId || a.campusId === selectedCampusId);
    }
    return found.arms;
  }, [createClassId, classes, selectedCampusId]);

  // Selected Arm & Staff Eligibility Helper for Create Modal
  const selectedArmForCreate = React.useMemo(() => {
    return currentClassArms.find((a) => a.id === createArmId) || null;
  }, [currentClassArms, createArmId]);

  const armCampusIdForCreate = selectedArmForCreate?.campusId || null;

  const { eligibleStaffForCreate, otherStaffForCreate } = React.useMemo(() => {
    if (!armCampusIdForCreate) {
      return { eligibleStaffForCreate: staffList, otherStaffForCreate: [] };
    }
    const eligible: StaffProfileItem[] = [];
    const other: StaffProfileItem[] = [];

    for (const st of staffList) {
      const isPrimary = st.primaryCampusId === armCampusIdForCreate;
      const isAllocated = Array.isArray(st.campusAllocations) && st.campusAllocations.some((ca: any) => ca.campusId === armCampusIdForCreate);
      if (isPrimary || isAllocated) {
        eligible.push(st);
      } else {
        other.push(st);
      }
    }
    return { eligibleStaffForCreate: eligible, otherStaffForCreate: other };
  }, [staffList, armCampusIdForCreate]);

  const selectedStaffObjForCreate = React.useMemo(() => {
    return staffList.find((st) => st.id === createStaffId) || null;
  }, [staffList, createStaffId]);

  const isCrossCampusWarning = React.useMemo(() => {
    if (!selectedStaffObjForCreate || !armCampusIdForCreate) return false;
    const isPrimary = selectedStaffObjForCreate.primaryCampusId === armCampusIdForCreate;
    const isAllocated = Array.isArray(selectedStaffObjForCreate.campusAllocations) && selectedStaffObjForCreate.campusAllocations.some((ca: any) => ca.campusId === armCampusIdForCreate);
    return !isPrimary && !isAllocated;
  }, [selectedStaffObjForCreate, armCampusIdForCreate]);

  // Create Assignment Action
  const handleCreateAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);

    if (!createYearId) {
      setCreateError('Academic session is required.');
      return;
    }
    if (!createSubjectId) {
      setCreateError('Please select a subject.');
      return;
    }
    if (!createClassId) {
      setCreateError('Please select a class.');
      return;
    }
    if (!createStaffId) {
      setCreateError('Please select an active teacher.');
      return;
    }

    setIsSubmitting(true);
    try {
      const payload: any = {
        academicYearId: createYearId,
        subjectId: createSubjectId,
        classId: createClassId,
        staffProfileId: createStaffId,
        role: createRole,
        notes: createNotes.trim() || undefined,
        classArmId: createArmId && createArmId !== 'CLASS_WIDE' ? createArmId : null,
      };

      const res = await apiFetch(`/api/v1/teacher-assignments?schoolId=${selectedSchoolId}`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      if (res.success) {
        setIsCreateModalOpen(false);
        setMessage('Teaching assignment created successfully.');
        setCreateNotes('');
        fetchAssignments();
        setTimeout(() => setMessage(null), 4000);
      } else {
        const errorDetail = res.message || 'Assignment creation failed';
        setCreateError(errorDetail);
      }
    } catch (err: any) {
      setCreateError(err.message || 'Network error occurred');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Edit Assignment Action
  const handleEditAssignment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAssignment) return;
    setEditError(null);
    setIsSubmitting(true);

    try {
      const res = await apiFetch(`/api/v1/teacher-assignments/${editingAssignment.id}?schoolId=${selectedSchoolId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          role: editRole,
          notes: editNotes.trim() || undefined,
        }),
      });

      if (res.success) {
        setIsEditModalOpen(false);
        setEditingAssignment(null);
        setMessage('Assignment updated successfully.');
        fetchAssignments();
        setTimeout(() => setMessage(null), 4000);
      } else {
        setEditError(res.message || 'Update failed');
      }
    } catch (err: any) {
      setEditError(err.message || 'Network error occurred');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Status Action (Deactivate / Reactivate)
  const handleStatusChange = async () => {
    if (!targetAssignment) return;
    setStatusModalError(null);
    setIsSubmitting(true);

    const endpoint = statusAction === 'DEACTIVATE' ? 'deactivate' : 'reactivate';
    try {
      const res = await apiFetch(`/api/v1/teacher-assignments/${targetAssignment.id}/${endpoint}?schoolId=${selectedSchoolId}`, {
        method: 'POST',
      });

      if (res.success) {
        setIsStatusModalOpen(false);
        setTargetAssignment(null);
        setMessage(`Assignment successfully ${statusAction === 'DEACTIVATE' ? 'deactivated' : 'reactivated'}.`);
        fetchAssignments();
        setTimeout(() => setMessage(null), 4000);
      } else {
        setStatusModalError(res.message || `Failed to ${statusAction.toLowerCase()} assignment.`);
      }
    } catch (err: any) {
      setStatusModalError(err.message || 'Operation failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
        Loading SchoolOS Workspace...
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', minHeight: '100vh', paddingBottom: '3rem' }}>
      {/* STATIONARY TOP CONTROL BAR */}
      <header className="glass-panel" style={{
        padding: '1.25rem 1.75rem',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '1rem',
        position: 'sticky',
        top: '1rem',
        zIndex: 30,
        boxShadow: '0 8px 32px rgba(0, 0, 0, 0.35)',
        backdropFilter: 'blur(16px)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <button
            onClick={() => router.push('/dashboard')}
            className="btn-secondary"
            style={{ padding: '0.5rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            title="Back to Dashboard"
          >
            <ArrowLeft size={18} />
          </button>
          <div style={{
            width: '44px',
            height: '44px',
            borderRadius: '10px',
            background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.25) 0%, rgba(20, 184, 166, 0.25) 100%)',
            border: '1px solid var(--gold-primary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#FDE68A'
          }}>
            <GraduationCap size={22} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <h1 style={{ fontSize: '1.35rem', fontWeight: 800 }}>
                {isTeacherOnly ? 'My Teaching Assignments' : 'Teacher Subject Assignments'}
              </h1>
              <span style={{ fontSize: '0.7rem', padding: '2px 8px', borderRadius: '4px', background: 'rgba(20, 184, 166, 0.2)', color: '#5EEAD4', border: '1px solid rgba(20, 184, 166, 0.4)' }}>
                {isTeacherOnly ? 'Teacher Self-Service' : 'Step 5D.2'}
              </span>
            </div>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
              {isTeacherOnly
                ? 'Your authorized pedagogical assignments, subject cohorts, and teaching roles.'
                : 'Pedagogical Linkage, Class-Arm Mutex Boundaries & Multi-Campus Compliance'}
            </p>
          </div>
        </div>

        {/* Global Selectors & Action Buttons */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          {/* School Selector */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', background: 'var(--input-bg)', padding: '0.35rem 0.75rem', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
            <School size={15} color="#F59E0B" />
            <select
              value={selectedSchoolId}
              onChange={(e) => {
                setSelectedSchoolId(e.target.value);
                setPage(1);
              }}
              style={{ background: 'transparent', border: 'none', color: 'var(--text-primary)', fontSize: '0.85rem', fontWeight: 600, outline: 'none' }}
            >
              {availableSchools.map((s) => (
                <option key={s.id} value={s.id} style={{ background: '#111827', color: '#FFF' }}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>
          </div>

          {/* Academic Session Selector */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', background: 'var(--input-bg)', padding: '0.35rem 0.75rem', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
            <Calendar size={15} color="#14B8A6" />
            <select
              value={selectedYearId}
              onChange={(e) => {
                setSelectedYearId(e.target.value);
                setPage(1);
              }}
              style={{ background: 'transparent', border: 'none', color: 'var(--text-primary)', fontSize: '0.85rem', fontWeight: 600, outline: 'none' }}
            >
              {academicYears.map((y) => (
                <option key={y.id} value={y.id} style={{ background: '#111827', color: '#FFF' }}>
                  {y.name} {y.isCurrent ? '★ Current' : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Campus Selector */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', background: 'var(--input-bg)', padding: '0.35rem 0.75rem', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
            <Building2 size={15} color="#3B82F6" />
            <select
              value={selectedCampusId}
              onChange={(e) => {
                setSelectedCampusId(e.target.value);
                setPage(1);
              }}
              style={{ background: 'transparent', border: 'none', color: 'var(--text-primary)', fontSize: '0.85rem', fontWeight: 600, outline: 'none' }}
            >
              <option value="ALL" style={{ background: '#111827', color: '#FFF' }}>
                All Campuses
              </option>
              {campuses.map((c) => (
                <option key={c.id} value={c.id} style={{ background: '#111827', color: '#FFF' }}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {/* Teacher Self-Service Toggle / Badge */}
          {isAdmin ? (
            <button
              onClick={() => setIsMyAssignmentsMode(!isMyAssignmentsMode)}
              className="btn-secondary"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.55rem 0.9rem',
                fontSize: '0.82rem',
                background: isMyAssignmentsMode ? 'rgba(20, 184, 166, 0.25)' : undefined,
                borderColor: isMyAssignmentsMode ? 'var(--teal-primary)' : undefined,
                color: isMyAssignmentsMode ? '#5EEAD4' : undefined,
              }}
            >
              <UserCheck size={16} />
              <span>{isMyAssignmentsMode ? 'My View' : 'All Staff'}</span>
            </button>
          ) : (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.45rem 0.85rem',
                fontSize: '0.82rem',
                background: 'rgba(20, 184, 166, 0.2)',
                borderRadius: '8px',
                border: '1px solid rgba(20, 184, 166, 0.4)',
                color: '#5EEAD4',
                fontWeight: 600,
              }}
            >
              <UserCheck size={15} />
              <span>Self-Service</span>
            </div>
          )}

          {/* Refresh Button */}
          <button
            onClick={fetchAssignments}
            className="btn-secondary"
            style={{ padding: '0.55rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            title="Refresh list"
          >
            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
          </button>

          {/* Create Assignment Button (Admins only) */}
          {isAdmin && (
            <button
              id="create-assignment-btn"
              onClick={() => {
                setCreateError(null);
                setIsCreateModalOpen(true);
              }}
              className="btn-primary"
              style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.55rem 1.15rem' }}
            >
              <Plus size={16} />
              <span>Assign Teacher</span>
            </button>
          )}
        </div>
      </header>

      {/* NOTIFICATIONS & TOASTS */}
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

      {/* FILTER & SEARCH PANEL */}
      <section className="glass-panel" style={{ padding: '1rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
          {/* Status Tabs */}
          <div style={{ display: 'flex', background: 'rgba(0, 0, 0, 0.25)', padding: '3px', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
            {['ACTIVE', 'INACTIVE', 'ALL'].map((st) => (
              <button
                key={st}
                onClick={() => {
                  setSelectedStatus(st);
                  setPage(1);
                }}
                style={{
                  padding: '0.4rem 1rem',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  borderRadius: '6px',
                  border: 'none',
                  cursor: 'pointer',
                  background: selectedStatus === st ? 'var(--gold-primary)' : 'transparent',
                  color: selectedStatus === st ? '#111827' : 'var(--text-secondary)',
                  transition: 'all 0.2s ease',
                }}
              >
                {st === 'ACTIVE' ? 'Active' : st === 'INACTIVE' ? 'Inactive' : 'All'}
              </button>
            ))}
          </div>

          {/* Search Input */}
          <div style={{ flex: 1, minWidth: '220px', maxWidth: '400px', position: 'relative' }}>
            <Search size={16} color="var(--text-secondary)" style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)' }} />
            <input
              type="text"
              placeholder="Search by teacher, subject, or class..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="input-field"
              style={{ paddingLeft: '2.25rem', width: '100%', fontSize: '0.85rem' }}
            />
          </div>

          {/* Quick Filters */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            {/* Subject Filter */}
            <select
              value={selectedSubjectFilter}
              onChange={(e) => {
                setSelectedSubjectFilter(e.target.value);
                setPage(1);
              }}
              className="input-field"
              style={{ fontSize: '0.82rem', padding: '0.45rem 0.75rem' }}
            >
              <option value="ALL">All Subjects</option>
              {subjects.map((sub) => (
                <option key={sub.id} value={sub.id}>
                  {sub.name} ({sub.code})
                </option>
              ))}
            </select>

            {/* Class Filter */}
            <select
              value={selectedClassFilter}
              onChange={(e) => {
                setSelectedClassFilter(e.target.value);
                setPage(1);
              }}
              className="input-field"
              style={{ fontSize: '0.82rem', padding: '0.45rem 0.75rem' }}
            >
              <option value="ALL">All Classes</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </select>

            {/* Role Filter */}
            <select
              value={selectedRole}
              onChange={(e) => {
                setSelectedRole(e.target.value);
                setPage(1);
              }}
              className="input-field"
              style={{ fontSize: '0.82rem', padding: '0.45rem 0.75rem' }}
            >
              <option value="ALL">All Roles</option>
              <option value="PRIMARY">Primary Teacher</option>
              <option value="CO_TEACHER">Co-Teacher</option>
              <option value="ASSISTANT">Assistant</option>
            </select>
          </div>
        </div>
      </section>

      {/* DATA TABLE / LIST VIEW WITH PINNED HEADER */}
      <section className="glass-panel" style={{ padding: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        <div style={{ overflowX: 'auto', maxHeight: '65vh', overflowY: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.875rem' }}>
            <thead style={{
              position: 'sticky',
              top: 0,
              background: '#0B1524',
              zIndex: 10,
              boxShadow: '0 2px 8px rgba(0,0,0,0.4)',
              borderBottom: '2px solid var(--border-color)',
            }}>
              <tr>
                <th style={{ padding: '0.85rem 1.25rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Teacher</th>
                <th style={{ padding: '0.85rem 1.25rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Subject</th>
                <th style={{ padding: '0.85rem 1.25rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Class & Scope</th>
                <th style={{ padding: '0.85rem 1.25rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Role</th>
                <th style={{ padding: '0.85rem 1.25rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Status</th>
                <th style={{ padding: '0.85rem 1.25rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Integrity & Campus</th>
                <th style={{ padding: '0.85rem 1.25rem', color: 'var(--text-secondary)', fontWeight: 600, textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredAssignments.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-secondary)' }}>
                    {loading ? (
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}>
                        <RefreshCw size={18} className="animate-spin" />
                        <span>Loading assignments...</span>
                      </div>
                    ) : (
                      <div>
                        <BookOpen size={36} color="var(--text-secondary)" style={{ margin: '0 auto 0.75rem', opacity: 0.5 }} />
                        <p style={{ fontWeight: 600, fontSize: '0.95rem' }}>
                          {isMyAssignmentsMode ? 'No personal teaching assignments found' : 'No teaching assignments found'}
                        </p>
                        <p style={{ fontSize: '0.8rem', marginTop: '0.25rem' }}>
                          {isMyAssignmentsMode
                            ? 'You currently have no classes or cohorts allocated for this academic session. Please contact your school administrator if your schedule is pending.'
                            : 'Adjust filters or assign teachers using the button above.'}
                        </p>
                      </div>
                    )}
                  </td>
                </tr>
              ) : (
                filteredAssignments.map((a) => {
                  const teacherName = a.staffProfile ? `${a.staffProfile.firstName} ${a.staffProfile.lastName}` : 'Unassigned';
                  const staffNo = a.staffProfile?.staffNumber || '—';
                  const primaryCampusName = a.staffProfile?.primaryCampus?.name || 'Primary Campus';

                  return (
                    <tr
                      key={a.id}
                      style={{
                        borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
                        transition: 'background 0.15s ease',
                      }}
                      className="table-row-hover"
                    >
                      {/* Teacher Profile */}
                      <td style={{ padding: '0.85rem 1.25rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                          <div style={{
                            width: '36px',
                            height: '36px',
                            borderRadius: '8px',
                            background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.2) 0%, rgba(20, 184, 166, 0.2) 100%)',
                            border: '1px solid rgba(245, 158, 11, 0.3)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontWeight: 700,
                            color: '#FDE68A',
                            fontSize: '0.8rem',
                          }}>
                            {teacherName.charAt(0)}
                          </div>
                          <div>
                            <p style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{teacherName}</p>
                            <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>SN: {staffNo}</p>
                          </div>
                        </div>
                      </td>

                      {/* Subject */}
                      <td style={{ padding: '0.85rem 1.25rem' }}>
                        <div>
                          <p style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{a.subject?.name || '—'}</p>
                          <span style={{ fontSize: '0.72rem', color: 'var(--teal-primary)', fontWeight: 600 }}>
                            {a.subject?.code || ''}
                          </span>
                        </div>
                      </td>

                      {/* Class & Scope */}
                      <td style={{ padding: '0.85rem 1.25rem' }}>
                        <div>
                          <p style={{ fontWeight: 600 }}>{a.class?.name || '—'}</p>
                          {a.classArm ? (
                            <span style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.3rem',
                              fontSize: '0.72rem',
                              padding: '2px 6px',
                              borderRadius: '4px',
                              background: 'rgba(59, 130, 246, 0.15)',
                              color: '#93C5FD',
                              border: '1px solid rgba(59, 130, 246, 0.3)',
                              marginTop: '2px',
                            }}>
                              Arm: {a.classArm.name} {a.classArm.campus ? `(${a.classArm.campus.name})` : ''}
                            </span>
                          ) : (
                            <span style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.3rem',
                              fontSize: '0.72rem',
                              padding: '2px 6px',
                              borderRadius: '4px',
                              background: 'rgba(139, 92, 246, 0.15)',
                              color: '#C4B5FD',
                              border: '1px solid rgba(139, 92, 246, 0.3)',
                              marginTop: '2px',
                            }}>
                              Class-Wide
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Role Badge */}
                      <td style={{ padding: '0.85rem 1.25rem' }}>
                        {a.role === 'PRIMARY' && (
                          <span style={{
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            padding: '3px 8px',
                            borderRadius: '6px',
                            background: 'rgba(245, 158, 11, 0.15)',
                            color: '#FDE68A',
                            border: '1px solid #F59E0B',
                          }}>
                            ★ Primary
                          </span>
                        )}
                        {a.role === 'CO_TEACHER' && (
                          <span style={{
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            padding: '3px 8px',
                            borderRadius: '6px',
                            background: 'rgba(20, 184, 166, 0.15)',
                            color: '#5EEAD4',
                            border: '1px solid #14B8A6',
                          }}>
                            Co-Teacher
                          </span>
                        )}
                        {a.role === 'ASSISTANT' && (
                          <span style={{
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            padding: '3px 8px',
                            borderRadius: '6px',
                            background: 'rgba(99, 102, 241, 0.15)',
                            color: '#A5B4FC',
                            border: '1px solid #6366F1',
                          }}>
                            Assistant
                          </span>
                        )}
                      </td>

                      {/* Status */}
                      <td style={{ padding: '0.85rem 1.25rem' }}>
                        <span style={{
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          padding: '2px 7px',
                          borderRadius: '4px',
                          background: a.status === 'ACTIVE' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                          color: a.status === 'ACTIVE' ? '#6EE7B7' : '#FCA5A5',
                          border: a.status === 'ACTIVE' ? '1px solid #10B981' : '1px solid #EF4444',
                        }}>
                          {a.status}
                        </span>
                      </td>

                      {/* Integrity & Campus Mismatch Flag */}
                      <td style={{ padding: '0.85rem 1.25rem' }}>
                        {a.campusAllocationMismatch ? (
                          <div style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                            fontSize: '0.72rem',
                            fontWeight: 600,
                            padding: '3px 8px',
                            borderRadius: '6px',
                            background: 'rgba(245, 158, 11, 0.2)',
                            color: '#FDE68A',
                            border: '1px solid #F59E0B',
                          }} title="Ineligible for future timetable scheduling in Step 5D.4 until resolved in Step 5C HR or reassigned.">
                            <AlertTriangle size={14} color="#F59E0B" />
                            <span>Campus Mismatch</span>
                          </div>
                        ) : (
                          <div style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                            fontSize: '0.72rem',
                            color: '#10B981',
                          }}>
                            <CheckCircle2 size={14} />
                            <span>Aligned</span>
                          </div>
                        )}
                      </td>

                      {/* Actions */}
                      <td style={{ padding: '0.85rem 1.25rem', textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', justifyContent: 'flex-end' }}>
                          {a.status === 'ACTIVE' && (
                            <button
                              id={`open-gradebook-btn-${a.id}`}
                              onClick={() => {
                                const year = academicYears.find((y) => y.id === a.academicYearId);
                                const currentTerm = year?.terms?.find((t) => t.isCurrent) || year?.terms?.[0];
                                setGradebookTermId(currentTerm?.id || '');
                                setActiveGradebookAssignment(a);
                              }}
                              className="btn-secondary"
                              style={{
                                padding: '0.35rem 0.65rem',
                                fontSize: '0.75rem',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                                color: '#34D399',
                                border: '1px solid rgba(16, 185, 129, 0.4)',
                                background: 'rgba(16, 185, 129, 0.12)',
                                borderRadius: '6px',
                                cursor: 'pointer',
                              }}
                              title="Open Score Entry Gradebook"
                            >
                              <BookOpen size={13} />
                              <span>Gradebook</span>
                            </button>
                          )}

                          {isAdmin ? (
                            <>
                              <button
                                onClick={() => {
                                  setEditingAssignment(a);
                                  setEditRole(a.role);
                                  setEditNotes(a.notes || '');
                                  setEditError(null);
                                  setIsEditModalOpen(true);
                                }}
                                className="btn-secondary"
                                style={{ padding: '0.35rem 0.6rem', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}
                                title="Edit role / notes"
                              >
                                <Edit2 size={13} />
                                <span>Edit</span>
                              </button>

                              {a.status === 'ACTIVE' ? (
                                <button
                                  onClick={() => {
                                    setTargetAssignment(a);
                                    setStatusAction('DEACTIVATE');
                                    setStatusModalError(null);
                                    setIsStatusModalOpen(true);
                                  }}
                                  className="btn-secondary"
                                  style={{ padding: '0.35rem 0.6rem', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.3rem', color: '#FCA5A5' }}
                                  title="Deactivate assignment"
                                >
                                  <PowerOff size={13} />
                                  <span>Deactivate</span>
                                </button>
                              ) : (
                                <button
                                  onClick={() => {
                                    setTargetAssignment(a);
                                    setStatusAction('REACTIVATE');
                                    setStatusModalError(null);
                                    setIsStatusModalOpen(true);
                                  }}
                                  className="btn-secondary"
                                  style={{ padding: '0.35rem 0.6rem', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.3rem', color: '#6EE7B7' }}
                                  title="Reactivate assignment"
                                >
                                  <RotateCcw size={13} />
                                  <span>Reactivate</span>
                                </button>
                              )}
                            </>
                          ) : !a.status || a.status !== 'ACTIVE' ? (
                            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                              Read-Only
                            </span>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* PAGINATION FOOTER */}
        {!isMyAssignmentsMode && totalPages > 1 && (
          <div style={{
            padding: '0.75rem 1.5rem',
            background: '#0B1524',
            borderTop: '1px solid var(--border-color)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: '0.85rem',
            color: 'var(--text-secondary)',
          }}>
            <span>Showing {filteredAssignments.length} of {totalItems} assignments</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <button
                onClick={() => setPage((p) => Math.max(p - 1, 1))}
                disabled={page <= 1}
                className="btn-secondary"
                style={{ padding: '0.35rem 0.75rem', display: 'flex', alignItems: 'center', gap: '0.2rem' }}
              >
                <ChevronLeft size={16} />
                <span>Prev</span>
              </button>
              <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                Page {page} of {totalPages}
              </span>
              <button
                onClick={() => setPage((p) => Math.min(p + 1, totalPages))}
                disabled={page >= totalPages}
                className="btn-secondary"
                style={{ padding: '0.35rem 0.75rem', display: 'flex', alignItems: 'center', gap: '0.2rem' }}
              >
                <span>Next</span>
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        )}
      </section>

      {/* CREATE ASSIGNMENT MODAL */}
      {isCreateModalOpen && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          width: '100vw',
          height: '100vh',
          background: 'rgba(0, 0, 0, 0.75)',
          backdropFilter: 'blur(6px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 50,
          padding: '1rem',
        }}>
          <div className="glass-panel" style={{
            width: '100%',
            maxWidth: '560px',
            padding: '1.75rem',
            borderRadius: '12px',
            boxShadow: '0 16px 48px rgba(0, 0, 0, 0.5)',
            border: '1px solid var(--border-focus)',
            background: '#0F1A2A',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.25rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <GraduationCap size={20} color="#F59E0B" />
                <h2 style={{ fontSize: '1.15rem', fontWeight: 700 }}>New Teacher Subject Assignment</h2>
              </div>
              <button
                onClick={() => setIsCreateModalOpen(false)}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}
              >
                <X size={20} />
              </button>
            </div>

            {createError && (
              <div style={{
                background: 'rgba(239, 68, 68, 0.15)',
                border: '1px solid #EF4444',
                color: '#FCA5A5',
                padding: '0.65rem 1rem',
                borderRadius: '8px',
                fontSize: '0.82rem',
                marginBottom: '1rem',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '0.5rem',
              }}>
                <AlertCircle size={16} style={{ marginTop: '2px', flexShrink: 0 }} />
                <span>{createError}</span>
              </div>
            )}

            <form onSubmit={handleCreateAssignment} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {/* Academic Year */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.3rem', color: 'var(--text-secondary)' }}>
                  Academic Session *
                </label>
                <select
                  value={createYearId}
                  onChange={(e) => setCreateYearId(e.target.value)}
                  className="input-field"
                  style={{ width: '100%', fontSize: '0.85rem' }}
                  required
                >
                  <option value="">Select session...</option>
                  {academicYears.map((y) => (
                    <option key={y.id} value={y.id}>
                      {y.name} {y.isCurrent ? '★ (Current)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* Subject */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.3rem', color: 'var(--text-secondary)' }}>
                  Subject *
                </label>
                <select
                  value={createSubjectId}
                  onChange={(e) => setCreateSubjectId(e.target.value)}
                  className="input-field"
                  style={{ width: '100%', fontSize: '0.85rem' }}
                  required
                >
                  <option value="">Select subject...</option>
                  {subjects.map((sub) => (
                    <option key={sub.id} value={sub.id}>
                      {sub.name} ({sub.code})
                    </option>
                  ))}
                </select>
              </div>

              {/* Class & Arm */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.3rem', color: 'var(--text-secondary)' }}>
                    Class *
                  </label>
                  <select
                    value={createClassId}
                    onChange={(e) => {
                      setCreateClassId(e.target.value);
                      setCreateArmId('');
                    }}
                    className="input-field"
                    style={{ width: '100%', fontSize: '0.85rem' }}
                    required
                  >
                    <option value="">Select class...</option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.3rem', color: 'var(--text-secondary)' }}>
                    Arm / Scope
                  </label>
                  <select
                    value={createArmId}
                    onChange={(e) => setCreateArmId(e.target.value)}
                    className="input-field"
                    style={{ width: '100%', fontSize: '0.85rem' }}
                    disabled={!createClassId}
                  >
                    <option value="CLASS_WIDE">Class-Wide (All Arms)</option>
                    {currentClassArms.map((a) => (
                      <option key={a.id} value={a.id}>
                        Arm {a.name} {a.campus ? `(${a.campus.name})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Teacher (Staff Profile) */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.3rem', color: 'var(--text-secondary)' }}>
                  Assigned Teacher *
                </label>
                <select
                  value={createStaffId}
                  onChange={(e) => setCreateStaffId(e.target.value)}
                  className="input-field"
                  style={{ width: '100%', fontSize: '0.85rem' }}
                  required
                >
                  <option value="">Select teaching staff...</option>
                  {eligibleStaffForCreate.length > 0 && (
                    <optgroup label={armCampusIdForCreate ? `Eligible Teachers (${selectedArmForCreate?.campus?.name || 'Arm Campus'})` : 'Active Teachers'}>
                      {eligibleStaffForCreate.map((st) => (
                        <option key={st.id} value={st.id}>
                          ✓ {st.firstName} {st.lastName} ({st.staffNumber}) — {st.primaryCampusId === armCampusIdForCreate ? 'Primary Station' : (st.primaryCampus?.name || 'Stationed')}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {otherStaffForCreate.length > 0 && (
                    <optgroup label="Other Teachers (Cross-Campus Allocation Warning)">
                      {otherStaffForCreate.map((st) => (
                        <option key={st.id} value={st.id}>
                          ⚠️ {st.firstName} {st.lastName} ({st.staffNumber}) — Station: {st.primaryCampus?.name || 'Other Campus'}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
                {isCrossCampusWarning && (
                  <div style={{
                    marginTop: '0.4rem',
                    padding: '0.5rem 0.75rem',
                    borderRadius: '6px',
                    background: 'rgba(245, 158, 11, 0.15)',
                    border: '1px solid rgba(245, 158, 11, 0.3)',
                    color: '#FDE68A',
                    fontSize: '0.78rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem'
                  }}>
                    <AlertTriangle size={15} color="#F59E0B" style={{ flexShrink: 0 }} />
                    <span>
                      Cross-Campus Notice: {selectedStaffObjForCreate?.firstName} {selectedStaffObjForCreate?.lastName} is stationed at {selectedStaffObjForCreate?.primaryCampus?.name || 'another campus'}. This assignment is permitted but will carry a Campus Mismatch indicator.
                    </span>
                  </div>
                )}
              </div>

              {/* Assignment Role */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.3rem', color: 'var(--text-secondary)' }}>
                  Assignment Role *
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.5rem' }}>
                  {(['PRIMARY', 'CO_TEACHER', 'ASSISTANT'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setCreateRole(r)}
                      style={{
                        padding: '0.5rem',
                        fontSize: '0.8rem',
                        fontWeight: 700,
                        borderRadius: '6px',
                        border: createRole === r ? '1px solid var(--gold-primary)' : '1px solid var(--border-color)',
                        background: createRole === r ? 'rgba(245, 158, 11, 0.2)' : 'rgba(0,0,0,0.2)',
                        color: createRole === r ? '#FDE68A' : 'var(--text-secondary)',
                        cursor: 'pointer',
                      }}
                    >
                      {r === 'PRIMARY' ? '★ Primary' : r === 'CO_TEACHER' ? 'Co-Teacher' : 'Assistant'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Notes */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.3rem', color: 'var(--text-secondary)' }}>
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g., Lead syllabus coordinator, Lab session leader..."
                  value={createNotes}
                  onChange={(e) => setCreateNotes(e.target.value)}
                  maxLength={500}
                  className="input-field"
                  style={{ width: '100%', fontSize: '0.85rem' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="btn-secondary"
                  style={{ padding: '0.5rem 1rem' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="btn-primary"
                  style={{ padding: '0.5rem 1.25rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
                >
                  {isSubmitting ? <RefreshCw size={14} className="animate-spin" /> : <Plus size={16} />}
                  <span>Save Assignment</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT ROLE / NOTES MODAL */}
      {isEditModalOpen && editingAssignment && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          width: '100vw',
          height: '100vh',
          background: 'rgba(0, 0, 0, 0.75)',
          backdropFilter: 'blur(6px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 50,
          padding: '1rem',
        }}>
          <div className="glass-panel" style={{
            width: '100%',
            maxWidth: '500px',
            padding: '1.75rem',
            borderRadius: '12px',
            boxShadow: '0 16px 48px rgba(0, 0, 0, 0.5)',
            border: '1px solid var(--border-focus)',
            background: '#0F1A2A',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.25rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Edit2 size={18} color="#F59E0B" />
                <h2 style={{ fontSize: '1.15rem', fontWeight: 700 }}>Update Teaching Role</h2>
              </div>
              <button
                onClick={() => setIsEditModalOpen(false)}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}
              >
                <X size={20} />
              </button>
            </div>

            {editError && (
              <div style={{
                background: 'rgba(239, 68, 68, 0.15)',
                border: '1px solid #EF4444',
                color: '#FCA5A5',
                padding: '0.65rem 1rem',
                borderRadius: '8px',
                fontSize: '0.82rem',
                marginBottom: '1rem',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '0.5rem',
              }}>
                <AlertCircle size={16} style={{ marginTop: '2px', flexShrink: 0 }} />
                <span>{editError}</span>
              </div>
            )}

            <form onSubmit={handleEditAssignment} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {/* Readonly Summary Info */}
              <div style={{ background: 'rgba(0,0,0,0.25)', padding: '0.75rem', borderRadius: '8px', border: '1px solid var(--border-color)', fontSize: '0.82rem' }}>
                <p><strong>Teacher:</strong> {editingAssignment.staffProfile?.firstName} {editingAssignment.staffProfile?.lastName}</p>
                <p><strong>Subject:</strong> {editingAssignment.subject?.name} ({editingAssignment.subject?.code})</p>
                <p><strong>Class:</strong> {editingAssignment.class?.name} {editingAssignment.classArm ? `— Arm: ${editingAssignment.classArm.name}` : '(Class-Wide)'}</p>
              </div>

              {/* Role */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.3rem', color: 'var(--text-secondary)' }}>
                  Role *
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.5rem' }}>
                  {(['PRIMARY', 'CO_TEACHER', 'ASSISTANT'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setEditRole(r)}
                      style={{
                        padding: '0.5rem',
                        fontSize: '0.8rem',
                        fontWeight: 700,
                        borderRadius: '6px',
                        border: editRole === r ? '1px solid var(--gold-primary)' : '1px solid var(--border-color)',
                        background: editRole === r ? 'rgba(245, 158, 11, 0.2)' : 'rgba(0,0,0,0.2)',
                        color: editRole === r ? '#FDE68A' : 'var(--text-secondary)',
                        cursor: 'pointer',
                      }}
                    >
                      {r === 'PRIMARY' ? '★ Primary' : r === 'CO_TEACHER' ? 'Co-Teacher' : 'Assistant'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Notes */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.3rem', color: 'var(--text-secondary)' }}>
                  Notes
                </label>
                <input
                  type="text"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  maxLength={500}
                  className="input-field"
                  style={{ width: '100%', fontSize: '0.85rem' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => setIsEditModalOpen(false)}
                  className="btn-secondary"
                  style={{ padding: '0.5rem 1rem' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="btn-primary"
                  style={{ padding: '0.5rem 1.25rem' }}
                >
                  {isSubmitting ? 'Updating...' : 'Update Role'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* STATUS CONFIRMATION MODAL (DEACTIVATE / REACTIVATE) */}
      {isStatusModalOpen && targetAssignment && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          width: '100vw',
          height: '100vh',
          background: 'rgba(0, 0, 0, 0.75)',
          backdropFilter: 'blur(6px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 50,
          padding: '1rem',
        }}>
          <div className="glass-panel" style={{
            width: '100%',
            maxWidth: '460px',
            padding: '1.75rem',
            borderRadius: '12px',
            boxShadow: '0 16px 48px rgba(0, 0, 0, 0.5)',
            border: '1px solid var(--border-focus)',
            background: '#0F1A2A',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem' }}>
              <div style={{
                width: '40px',
                height: '40px',
                borderRadius: '8px',
                background: statusAction === 'DEACTIVATE' ? 'rgba(239, 68, 68, 0.2)' : 'rgba(16, 185, 129, 0.2)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: statusAction === 'DEACTIVATE' ? '#EF4444' : '#10B981',
              }}>
                {statusAction === 'DEACTIVATE' ? <PowerOff size={20} /> : <RotateCcw size={20} />}
              </div>
              <div>
                <h3 style={{ fontSize: '1.1rem', fontWeight: 700 }}>
                  {statusAction === 'DEACTIVATE' ? 'Deactivate Teaching Assignment' : 'Reactivate Teaching Assignment'}
                </h3>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  {statusAction === 'DEACTIVATE'
                    ? 'Soft-deactivate assignment while preserving history.'
                    : 'Reactivate assignment subject to mutex conflict validation.'}
                </p>
              </div>
            </div>

            {statusModalError && (
              <div style={{
                background: 'rgba(239, 68, 68, 0.15)',
                border: '1px solid #EF4444',
                color: '#FCA5A5',
                padding: '0.65rem 1rem',
                borderRadius: '8px',
                fontSize: '0.82rem',
                marginBottom: '1rem',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '0.5rem',
              }}>
                <AlertCircle size={16} style={{ marginTop: '2px', flexShrink: 0 }} />
                <span>{statusModalError}</span>
              </div>
            )}

            <p style={{ fontSize: '0.85rem', color: 'var(--text-primary)', marginBottom: '1.25rem' }}>
              Are you sure you want to {statusAction.toLowerCase()}{' '}
              <strong>{targetAssignment.staffProfile?.firstName} {targetAssignment.staffProfile?.lastName}</strong> for{' '}
              <strong>{targetAssignment.subject?.name}</strong> on <strong>{targetAssignment.class?.name}</strong>?
            </p>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button
                type="button"
                onClick={() => setIsStatusModalOpen(false)}
                className="btn-secondary"
                style={{ padding: '0.5rem 1rem' }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleStatusChange}
                disabled={isSubmitting}
                className="btn-primary"
                style={{
                  padding: '0.5rem 1.25rem',
                  background: statusAction === 'DEACTIVATE' ? '#DC2626' : undefined,
                  borderColor: statusAction === 'DEACTIVATE' ? '#EF4444' : undefined,
                }}
              >
                {isSubmitting ? 'Processing...' : statusAction === 'DEACTIVATE' ? 'Deactivate' : 'Reactivate'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* GRADEBOOK SCORE ENTRY MODAL */}
      {activeGradebookAssignment && (
        <div
          id="teacher-gradebook-modal-backdrop"
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.85)',
            backdropFilter: 'blur(6px)',
            zIndex: 9998,
            overflowY: 'auto',
            padding: '2rem 1rem',
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'center',
          }}
        >
          <div
            id="teacher-gradebook-modal-content"
            style={{
              width: '100%',
              maxWidth: '1280px',
              backgroundColor: '#0F172A',
              borderRadius: '16px',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.6)',
              overflow: 'hidden',
            }}
          >
            {/* Modal Subheader / Term Switcher */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '1rem 1.5rem',
                backgroundColor: '#1E293B',
                borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                <div
                  style={{
                    padding: '0.5rem',
                    borderRadius: '8px',
                    backgroundColor: 'rgba(20, 184, 166, 0.2)',
                    color: '#5EEAD4',
                  }}
                >
                  <BookOpen size={20} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: '#F8FAFC' }}>
                    Score Entry Gradebook
                  </h3>
                  <p style={{ margin: 0, fontSize: '0.8rem', color: '#94A3B8' }}>
                    {activeGradebookAssignment.subject?.name} • {activeGradebookAssignment.class?.name}
                    {activeGradebookAssignment.classArm ? ` (${activeGradebookAssignment.classArm.name})` : ''}
                  </p>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                {/* Term Selector */}
                {(() => {
                  const year = academicYears.find((y) => y.id === activeGradebookAssignment.academicYearId);
                  const terms = year?.terms || [];
                  if (terms.length <= 1) return null;
                  return (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <label htmlFor="gradebook-term-selector" style={{ fontSize: '0.8rem', color: '#CBD5E1', fontWeight: 600 }}>
                        Term:
                      </label>
                      <select
                        id="gradebook-term-selector"
                        value={gradebookTermId}
                        onChange={(e) => setGradebookTermId(e.target.value)}
                        style={{
                          backgroundColor: '#0F172A',
                          color: '#F8FAFC',
                          border: '1px solid rgba(255, 255, 255, 0.2)',
                          borderRadius: '6px',
                          padding: '0.35rem 0.65rem',
                          fontSize: '0.8rem',
                          fontWeight: 600,
                        }}
                      >
                        {terms.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name} {t.isCurrent ? '(Current)' : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })()}

                <button
                  type="button"
                  id="btn-close-gradebook-modal"
                  onClick={() => setActiveGradebookAssignment(null)}
                  style={{
                    backgroundColor: 'rgba(255, 255, 255, 0.08)',
                    border: 'none',
                    color: '#CBD5E1',
                    padding: '0.45rem',
                    borderRadius: '8px',
                    cursor: 'pointer',
                  }}
                  title="Close Gradebook"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Matrix Body */}
            <div style={{ padding: '1.25rem' }}>
              {gradebookTermId ? (
                <GradebookScoreMatrix
                  schoolId={selectedSchoolId}
                  academicYearId={activeGradebookAssignment.academicYearId}
                  termId={gradebookTermId}
                  classId={activeGradebookAssignment.classId}
                  classArmId={activeGradebookAssignment.classArmId}
                  subjectId={activeGradebookAssignment.subjectId}
                  onClose={() => setActiveGradebookAssignment(null)}
                />
              ) : (
                <div style={{ padding: '3rem', textAlign: 'center', color: '#94A3B8' }}>
                  No active term configured for this academic year. Please select or configure a term.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function TeacherAssignmentsPage() {
  return (
    <Suspense fallback={<div style={{ padding: '2rem', textAlign: 'center' }}>Loading...</div>}>
      <TeacherAssignmentsContent />
    </Suspense>
  );
}
