'use client';

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useAuth, TenantWorkspace } from '@/context/auth-context';
import { apiFetch } from '@/lib/api-client';
import {
  Briefcase,
  Users,
  Shield,
  MapPin,
  Calendar,
  Phone,
  Mail,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  Clock,
  Edit3,
  RefreshCw,
  Plus,
  Trash2,
  Link2,
  Unlink,
  Check,
  ChevronRight,
  Layers,
  Sparkles,
  AlertTriangle,
  History,
  Info,
  Building2,
  FolderTree,
  School
} from 'lucide-react';

interface CampusAllocation {
  id: string;
  campusId: string;
  roleTitle?: string | null;
  isPrimary: boolean;
  allocatedAt: string;
  campus?: {
    id: string;
    name: string;
    code: string;
  };
}

interface StaffDetail {
  id: string;
  tenantId: string;
  schoolId: string;
  primaryCampusId: string;
  userId: string | null;
  staffNumber: string;
  firstName: string;
  lastName: string;
  middleName?: string | null;
  gender: 'MALE' | 'FEMALE';
  dateOfBirth: string;
  joiningDate: string;
  phone?: string | null;
  email?: string | null;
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
  campusAllocations: CampusAllocation[];
  user?: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    platformRole: string;
  } | null;
}

interface StatusHistoryItem {
  id: string;
  previousStatus?: string | null;
  newStatus: string;
  cycle: number;
  exitDate?: string | null;
  reason?: string | null;
  effectiveDate: string;
  createdAt: string;
  metadata?: {
    genre?: 'GENESIS' | 'TRANSITION' | 'EXIT' | 'REINSTATEMENT';
    reason?: string;
    previousCycle?: number;
    newCycle?: number;
  } | null;
  changedByUser?: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
  } | null;
}

function StaffDetailContent() {
  const params = useParams();
  const searchParams = useSearchParams();
  const staffId = params.staffId as string;
  const querySchoolId = searchParams.get('schoolId');
  const { user, activeWorkspace, workspaces } = useAuth();
  const router = useRouter();

  // Selected school context
  const [schoolId, setSchoolId] = useState<string>('');
  const [ambiguousSchoolChoice, setAmbiguousSchoolChoice] = useState(false);
  const [campuses, setCampuses] = useState<any[]>([]);

  // Profile and history data
  const [staff, setStaff] = useState<StaffDetail | null>(null);
  const [history, setHistory] = useState<StatusHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [conflictWarning, setConflictWarning] = useState<string | null>(null);

  // Modals
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isStatusModalOpen, setIsStatusModalOpen] = useState(false);
  const [isReactivateModalOpen, setIsReactivateModalOpen] = useState(false);
  const [isReassignCampusModalOpen, setIsReassignCampusModalOpen] = useState(false);
  const [isAddAllocationModalOpen, setIsAddAllocationModalOpen] = useState(false);
  const [isLinkUserModalOpen, setIsLinkUserModalOpen] = useState(false);
  const [isUnlinkConfirmOpen, setIsUnlinkConfirmOpen] = useState(false);

  // Modal form states
  const [modalError, setModalError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Departments list for school
  const [departments, setDepartments] = useState<any[]>([]);

  // Edit Profile Form
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editMiddleName, setEditMiddleName] = useState('');
  const [editDesignation, setEditDesignation] = useState('');
  const [editDepartmentId, setEditDepartmentId] = useState('');

  // Status Change Form
  const [nextStatus, setNextStatus] = useState<string>('ON_LEAVE');
  const [statusReason, setStatusReason] = useState('');
  const [statusExitDate, setStatusExitDate] = useState(new Date().toISOString().split('T')[0]);
  const [statusEffectiveDate, setStatusEffectiveDate] = useState(new Date().toISOString().split('T')[0]);

  // Reactivate Form
  const [reactivateReason, setReactivateReason] = useState('');
  const [reactivateEffectiveDate, setReactivateEffectiveDate] = useState(new Date().toISOString().split('T')[0]);

  // Reassign Campus Form
  const [reassignCampusId, setReassignCampusId] = useState('');

  // Add Allocation Form
  const [allocateCampusId, setAllocateCampusId] = useState('');
  const [allocateRoleTitle, setAllocateRoleTitle] = useState('');

  // Link User Form
  const [targetUserId, setTargetUserId] = useState('');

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

  // Authoritative school context resolution
  useEffect(() => {
    if (querySchoolId) {
      setSchoolId(querySchoolId);
      setAmbiguousSchoolChoice(false);
    } else if (activeWorkspace?.schoolId) {
      setSchoolId(activeWorkspace.schoolId);
      setAmbiguousSchoolChoice(false);
    } else if (availableSchools.length === 1) {
      setSchoolId(availableSchools[0].id);
      setAmbiguousSchoolChoice(false);
    } else if (availableSchools.length > 1) {
      // Multi-school administrator: do NOT blindly guess school 0
      setSchoolId('');
      setAmbiguousSchoolChoice(true);
      setLoading(false);
    } else if (availableSchools.length === 0 && !querySchoolId) {
      setSchoolId('');
      setAmbiguousSchoolChoice(false);
      setLoading(false);
      setError("No authorized school context found in your session. Please select an active workspace.");
    }
  }, [querySchoolId, activeWorkspace, availableSchools]);

  // Auto-open edit modal if requested via ?edit=true
  const queryEdit = searchParams.get('edit');
  useEffect(() => {
    if ((queryEdit === 'true' || queryEdit === '1') && staff) {
      setModalError(null);
      setEditEmail(staff.email || '');
      setEditPhone(staff.phone || '');
      setEditMiddleName(staff.middleName || '');
      setEditDesignation(staff.designation || '');
      setEditDepartmentId(staff.departmentId || '');
      setIsEditModalOpen(true);
    }
  }, [queryEdit, staff]);

  // Load campuses
  const loadCampuses = useCallback(async (schId: string) => {
    try {
      const res = await apiFetch<any[]>(`api/v1/academics/campuses?schoolId=${schId}`);
      if (res.data) {
        setCampuses(res.data);
      }
    } catch (err: any) {
      console.warn("Could not load campuses:", err.message);
    }
  }, []);

  // Load departments
  const loadDepartments = useCallback(async (schId: string) => {
    try {
      const res = await apiFetch<{ items: any[] }>(`api/v1/departments?schoolId=${schId}&limit=100`);
      if (res.data?.items) {
        setDepartments(res.data.items);
      }
    } catch (err: any) {
      console.warn("Could not load departments:", err.message);
    }
  }, []);

  // Fetch staff profile & history
  const fetchStaffDetails = useCallback(async () => {
    if (!staffId) return;
    if (!schoolId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);

    try {
      const [profileRes, historyRes] = await Promise.all([
        apiFetch<StaffDetail>(`api/v1/staff/${staffId}?schoolId=${schoolId}`),
        apiFetch<StatusHistoryItem[]>(`api/v1/staff/${staffId}/history?schoolId=${schoolId}`),
      ]);

      if (profileRes.data) {
        setStaff(profileRes.data);
        // Pre-fill edit form values
        setEditEmail(profileRes.data.email || '');
        setEditPhone(profileRes.data.phone || '');
        setEditMiddleName(profileRes.data.middleName || '');
        setEditDesignation(profileRes.data.designation || '');
        setEditDepartmentId(profileRes.data.departmentId || '');
      }

      if (historyRes.data) {
        setHistory(historyRes.data);
      }
    } catch (err: any) {
      setError(err.message || "Failed to load staff profile details");
    } finally {
      setLoading(false);
    }
  }, [staffId, schoolId]);

  useEffect(() => {
    if (schoolId) {
      loadCampuses(schoolId);
      loadDepartments(schoolId);
      fetchStaffDetails();
    }
  }, [schoolId, loadCampuses, loadDepartments, fetchStaffDetails]);

  // Allowed next status transitions based on 10-state matrix
  const allowedTransitions = React.useMemo(() => {
    if (!staff) return [];
    switch (staff.status) {
      case 'ACTIVE':
        return [
          { status: 'ON_LEAVE', label: 'Place On Leave' },
          { status: 'SUSPENDED', label: 'Suspend Staff' },
          { status: 'RESIGNED', label: 'Record Resignation' },
          { status: 'TERMINATED', label: 'Terminate Employment' },
        ];
      case 'ON_LEAVE':
        return [
          { status: 'ACTIVE', label: 'Return to Active Duty' },
          { status: 'RESIGNED', label: 'Record Resignation' },
          { status: 'TERMINATED', label: 'Terminate Employment' },
        ];
      case 'SUSPENDED':
        return [
          { status: 'ACTIVE', label: 'Reinstate to Active Duty' },
          { status: 'RESIGNED', label: 'Record Resignation' },
          { status: 'TERMINATED', label: 'Terminate Employment' },
        ];
      default:
        return [];
    }
  }, [staff]);

  // Handle Edit Profile
  const handleUpdateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    setModalError(null);

    try {
      const payload: any = {
        designation: editDesignation.trim() ? editDesignation.trim() : null,
        departmentId: editDepartmentId.trim() ? editDepartmentId.trim() : null,
      };

      if (editEmail.trim()) {
        payload.email = editEmail.trim().toLowerCase();
      }
      if (editPhone.trim()) {
        payload.phone = editPhone.trim();
      } else {
        payload.phone = null;
      }
      if (editMiddleName.trim()) {
        payload.middleName = editMiddleName.trim();
      } else {
        payload.middleName = null;
      }

      const res = await apiFetch<StaffDetail>(`api/v1/staff/${staffId}?schoolId=${schoolId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });

      if (res.data) {
        setStaff(res.data);
        setMessage("Staff profile updated successfully");
        setIsEditModalOpen(false);
        // Reload from database to confirm and display persisted values
        await fetchStaffDetails();
      }
    } catch (err: any) {
      setModalError(err.message || "Failed to update profile");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Status Change with OCC Precondition (expectedStatus)
  const handleStatusChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staff) return;

    // Reason validation
    const reasonRequired =
      nextStatus === 'SUSPENDED' ||
      (staff.status === 'SUSPENDED' && nextStatus === 'ACTIVE') ||
      nextStatus === 'TERMINATED';

    if (reasonRequired && (!statusReason || statusReason.trim().length < 5)) {
      setModalError("A detailed reason of at least 5 characters is mandatory for this transition");
      return;
    }

    const isExit = nextStatus === 'TERMINATED' || nextStatus === 'RESIGNED';
    if (isExit) {
      if (!statusExitDate) {
        setModalError("Official exit date is required for contract termination or resignation");
        return;
      }
      if (new Date(statusExitDate) < new Date(staff.joiningDate)) {
        setModalError("Exit date cannot be before statutory joining date");
        return;
      }
    }

    setIsSubmitting(true);
    setModalError(null);
    setConflictWarning(null);

    try {
      const payload: any = {
        status: nextStatus,
        expectedStatus: staff.status, // Optimistic Concurrency Control Precondition
        reason: statusReason.trim(),
        effectiveDate: statusEffectiveDate,
      };

      if (isExit) {
        payload.exitDate = statusExitDate;
      }

      const res = await apiFetch<StaffDetail>(`api/v1/staff/${staffId}/status?schoolId=${schoolId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });

      if (res.data) {
        setStaff(res.data);
        setMessage(`Status changed to ${res.data.status} successfully`);
        setIsStatusModalOpen(false);
        setStatusReason('');
        fetchStaffDetails();
      }
    } catch (err: any) {
      if (err.statusCode === 409) {
        // Concurrency Conflict: Data changed in another session
        setConflictWarning(
          "Concurrent Mutation Detected (HTTP 409): This staff profile was updated in another session while you were viewing it. The latest records have been refreshed below. Please review before repeating this action."
        );
        setIsStatusModalOpen(false);
        fetchStaffDetails();
      } else {
        setModalError(err.message || "Failed to execute status transition");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Reactivation with OCC Precondition (expectedCycle)
  const handleReactivate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!staff) return;

    if (!reactivateReason || reactivateReason.trim().length < 10) {
      setModalError("Statutory reactivation justification must be at least 10 characters long");
      return;
    }

    setIsSubmitting(true);
    setModalError(null);
    setConflictWarning(null);

    try {
      const payload = {
        reason: reactivateReason.trim(),
        expectedCycle: staff.currentCycle, // Optimistic Concurrency Control Precondition
        effectiveDate: reactivateEffectiveDate,
      };

      const res = await apiFetch<StaffDetail>(`api/v1/staff/${staffId}/reactivate?schoolId=${schoolId}`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      if (res.data) {
        setStaff(res.data);
        setMessage(`Staff member reactivated successfully into Employment Cycle ${res.data.currentCycle}`);
        setIsReactivateModalOpen(false);
        setReactivateReason('');
        fetchStaffDetails();
      }
    } catch (err: any) {
      if (err.statusCode === 409) {
        // Concurrency Conflict on reactivation
        setConflictWarning(
          "Concurrent Reactivation Conflict (HTTP 409): This profile was already reactivated or its employment cycle changed in another session. The latest data has been refreshed below."
        );
        setIsReactivateModalOpen(false);
        fetchStaffDetails();
      } else {
        setModalError(err.message || "Failed to reactivate staff member");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Reassign Primary Campus
  const handleReassignCampus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reassignCampusId) {
      setModalError("Please select a target campus");
      return;
    }

    setIsSubmitting(true);
    setModalError(null);

    try {
      const res = await apiFetch<StaffDetail>(`api/v1/staff/${staffId}/campus?schoolId=${schoolId}`, {
        method: 'PATCH',
        body: JSON.stringify({ campusId: reassignCampusId }),
      });

      if (res.data) {
        setStaff(res.data);
        setMessage("Primary campus reassigned successfully");
        setIsReassignCampusModalOpen(false);
        fetchStaffDetails();
      }
    } catch (err: any) {
      setModalError(err.message || "Failed to reassign primary campus");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Add Secondary Campus Allocation
  const handleAddAllocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allocateCampusId) {
      setModalError("Please select a campus to allocate");
      return;
    }

    setIsSubmitting(true);
    setModalError(null);

    try {
      const payload: any = { campusId: allocateCampusId };
      if (allocateRoleTitle.trim()) payload.roleTitle = allocateRoleTitle.trim();

      await apiFetch(`api/v1/staff/${staffId}/campuses?schoolId=${schoolId}`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      setMessage("Secondary campus allocation added successfully");
      setIsAddAllocationModalOpen(false);
      setAllocateRoleTitle('');
      fetchStaffDetails();
    } catch (err: any) {
      setModalError(err.message || "Failed to allocate campus");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Remove Secondary Campus Allocation
  const handleRemoveAllocation = async (allocationCampusId: string) => {
    if (!confirm("Are you sure you want to remove this secondary campus allocation?")) {
      return;
    }

    try {
      await apiFetch(`api/v1/staff/${staffId}/campuses/${allocationCampusId}?schoolId=${schoolId}`, {
        method: 'DELETE',
      });

      setMessage("Secondary campus allocation removed");
      fetchStaffDetails();
    } catch (err: any) {
      setError(err.message || "Failed to remove campus allocation");
    }
  };

  // Handle Link User Account
  const handleLinkUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetUserId.trim()) {
      setModalError("Target User ID (UUID) is required");
      return;
    }

    setIsSubmitting(true);
    setModalError(null);

    try {
      const res = await apiFetch<StaffDetail>(`api/v1/staff/${staffId}/link-user?schoolId=${schoolId}`, {
        method: 'POST',
        body: JSON.stringify({ userId: targetUserId.trim() }),
      });

      if (res.data) {
        setStaff(res.data);
        setMessage("User account linked successfully to staff profile");
        setIsLinkUserModalOpen(false);
        setTargetUserId('');
        fetchStaffDetails();
      }
    } catch (err: any) {
      setModalError(err.message || "Failed to link user account");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Unlink User Account
  const handleUnlinkUser = async () => {
    setIsSubmitting(true);
    try {
      const res = await apiFetch<StaffDetail>(`api/v1/staff/${staffId}/link-user?schoolId=${schoolId}`, {
        method: 'DELETE',
      });

      if (res.data) {
        setStaff(res.data);
        setMessage("User account unlinked from staff profile");
        setIsUnlinkConfirmOpen(false);
        fetchStaffDetails();
      }
    } catch (err: any) {
      setError(err.message || "Failed to unlink user account");
    } finally {
      setIsSubmitting(false);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'ACTIVE':
        return <span style={{ padding: '4px 10px', borderRadius: '6px', fontSize: '0.8rem', fontWeight: 700, background: 'rgba(16, 185, 129, 0.15)', color: '#34D399', border: '1px solid rgba(16, 185, 129, 0.3)' }}>ACTIVE</span>;
      case 'ON_LEAVE':
        return <span style={{ padding: '4px 10px', borderRadius: '6px', fontSize: '0.8rem', fontWeight: 700, background: 'rgba(245, 158, 11, 0.15)', color: '#FBBF24', border: '1px solid rgba(245, 158, 11, 0.3)' }}>ON LEAVE</span>;
      case 'SUSPENDED':
        return <span style={{ padding: '4px 10px', borderRadius: '6px', fontSize: '0.8rem', fontWeight: 700, background: 'rgba(239, 68, 68, 0.15)', color: '#F87171', border: '1px solid rgba(239, 68, 68, 0.3)' }}>SUSPENDED</span>;
      case 'TERMINATED':
        return <span style={{ padding: '4px 10px', borderRadius: '6px', fontSize: '0.8rem', fontWeight: 700, background: 'rgba(148, 163, 184, 0.15)', color: '#94A3B8', border: '1px solid rgba(148, 163, 184, 0.3)' }}>TERMINATED</span>;
      case 'RESIGNED':
        return <span style={{ padding: '4px 10px', borderRadius: '6px', fontSize: '0.8rem', fontWeight: 700, background: 'rgba(100, 116, 139, 0.15)', color: '#CBD5E1', border: '1px solid rgba(100, 116, 139, 0.3)' }}>RESIGNED</span>;
      default:
        return <span>{status}</span>;
    }
  };

  const getGenreBadge = (genre?: string) => {
    switch (genre) {
      case 'GENESIS':
        return <span style={{ padding: '2px 8px', borderRadius: '4px', fontSize: '0.72rem', fontWeight: 700, background: 'rgba(16, 185, 129, 0.15)', color: '#34D399', border: '1px solid rgba(16, 185, 129, 0.3)' }}>GENESIS</span>;
      case 'TRANSITION':
        return <span style={{ padding: '2px 8px', borderRadius: '4px', fontSize: '0.72rem', fontWeight: 700, background: 'rgba(59, 130, 246, 0.15)', color: '#93C5FD', border: '1px solid rgba(59, 130, 246, 0.3)' }}>TRANSITION</span>;
      case 'EXIT':
        return <span style={{ padding: '2px 8px', borderRadius: '4px', fontSize: '0.72rem', fontWeight: 700, background: 'rgba(239, 68, 68, 0.15)', color: '#F87171', border: '1px solid rgba(239, 68, 68, 0.3)' }}>EXIT</span>;
      case 'REINSTATEMENT':
        return <span style={{ padding: '2px 8px', borderRadius: '4px', fontSize: '0.72rem', fontWeight: 700, background: 'rgba(245, 158, 11, 0.15)', color: '#FBBF24', border: '1px solid rgba(245, 158, 11, 0.3)' }}>REINSTATEMENT</span>;
      default:
        return null;
    }
  };

  if (loading) {
    return (
      <main style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center', color: 'var(--text-secondary)' }}>
          <RefreshCw size={32} className="animate-spin" style={{ margin: '0 auto 1rem', display: 'block', color: 'var(--gold-glow)' }} />
          <p>Loading staff personnel profile...</p>
        </div>
      </main>
    );
  }

  // Ambiguous multi-school prompt
  if (ambiguousSchoolChoice && !schoolId) {
    return (
      <main style={{ minHeight: '100vh', padding: '2rem', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '1.25rem' }}>
        <div style={{
          width: '56px',
          height: '56px',
          borderRadius: '50%',
          background: 'rgba(245, 158, 11, 0.15)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'var(--gold-glow)'
        }}>
          <Building2 size={30} />
        </div>
        <h2 style={{ fontSize: '1.35rem', fontWeight: 800 }}>Select School Context</h2>
        <p style={{ color: 'var(--text-secondary)', maxWidth: '480px', textAlign: 'center', fontSize: '0.9rem', lineHeight: 1.5 }}>
          You hold administrative access across multiple schools. Please select the intended school to view this staff member's profile:
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', width: '100%', maxWidth: '420px', marginTop: '0.5rem' }}>
          {availableSchools.map((s) => (
            <button
              key={s.id}
              onClick={() => {
                setSchoolId(s.id);
                setAmbiguousSchoolChoice(false);
                router.replace(`/dashboard/staff/${staffId}?schoolId=${s.id}`);
              }}
              className="btn-secondary"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '0.85rem 1.25rem',
                fontSize: '0.95rem'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <School size={18} color="var(--teal-accent)" />
                <span style={{ fontWeight: 600 }}>{s.name}</span>
                <span style={{ fontFamily: 'monospace', fontSize: '0.8rem', color: 'var(--gold-glow)', background: 'rgba(217, 119, 6, 0.1)', padding: '1px 6px', borderRadius: '4px' }}>
                  {s.code}
                </span>
              </div>
              <ChevronRight size={16} />
            </button>
          ))}
        </div>
        <button
          onClick={() => router.push('/dashboard/staff')}
          className="btn-secondary"
          style={{ marginTop: '1rem', width: 'auto', fontSize: '0.85rem' }}
        >
          Return to Staff Directory
        </button>
      </main>
    );
  }

  if (error || !staff) {
    return (
      <main style={{ minHeight: '100vh', padding: '2rem', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '1rem' }}>
        <AlertCircle size={40} color="#EF4444" />
        <h2 style={{ fontSize: '1.25rem', fontWeight: 700 }}>Unable to Load Staff Profile</h2>
        <p style={{ color: 'var(--text-secondary)', maxWidth: '420px', textAlign: 'center' }}>{error || "Staff record not found"}</p>
        <button onClick={() => router.push(`/dashboard/staff?schoolId=${schoolId}`)} className="btn-secondary" style={{ width: 'auto' }}>
          Back to Staff Directory
        </button>
      </main>
    );
  }

  return (
    <main style={{ minHeight: '100vh', padding: '1.5rem clamp(0.75rem, 3vw, 1.5rem)', display: 'flex', flexDirection: 'column', gap: '1.75rem', maxWidth: '1280px', margin: '0 auto' }}>
      {/* Top Header / Breadcrumb */}
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '1.25rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <button
            onClick={() => router.push(`/dashboard/staff?schoolId=${schoolId}`)}
            className="btn-secondary"
            style={{ padding: '0.5rem 0.75rem', display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.85rem' }}
          >
            <ArrowLeft size={16} />
            <span>Staff Directory</span>
          </button>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <h1 style={{ fontSize: '1.5rem', fontWeight: 800 }}>
                {staff.firstName} {staff.middleName ? `${staff.middleName} ` : ''}{staff.lastName}
              </h1>
              {getStatusBadge(staff.status)}
            </div>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.75rem', marginTop: '0.2rem', flexWrap: 'wrap' }}>
              <span style={{ fontFamily: 'monospace', fontWeight: 700, color: 'var(--gold-glow)' }}>{staff.staffNumber}</span>
              {staff.designation && (
                <>
                  <span>•</span>
                  <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{staff.designation}</span>
                </>
              )}
              {staff.department && (
                <>
                  <span>•</span>
                  <span style={{ color: 'var(--teal-accent)', fontWeight: 600 }}>
                    {staff.department.name}
                    {staff.department.status === 'ARCHIVED' && ' (Archived)'}
                  </span>
                </>
              )}
              <span>•</span>
              <span>{staff.staffType}</span>
              <span>•</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                <Clock size={13} color="var(--gold-glow)" /> Cycle {staff.currentCycle}
              </span>
            </p>
          </div>
        </div>

        {/* Action Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <button
            id="edit-profile-btn"
            onClick={() => {
              setModalError(null);
              setEditEmail(staff.email || '');
              setEditPhone(staff.phone || '');
              setEditMiddleName(staff.middleName || '');
              setEditDesignation(staff.designation || '');
              setEditDepartmentId(staff.departmentId || '');
              setIsEditModalOpen(true);
            }}
            className="btn-secondary"
            style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.85rem', padding: '0.55rem 1rem' }}
          >
            <Edit3 size={15} />
            <span>Edit Profile</span>
          </button>

          {allowedTransitions.length > 0 && (
            <button
              id="change-status-btn"
              onClick={() => {
                setModalError(null);
                setNextStatus(allowedTransitions[0].status);
                setIsStatusModalOpen(true);
              }}
              className="btn-secondary"
              style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.85rem', padding: '0.55rem 1rem', borderColor: 'var(--gold-glow)', color: 'var(--gold-glow)' }}
            >
              <RefreshCw size={15} />
              <span>Change Status</span>
            </button>
          )}

          {(staff.status === 'TERMINATED' || staff.status === 'RESIGNED') && (
            <button
              id="reactivate-staff-btn"
              onClick={() => {
                setModalError(null);
                setIsReactivateModalOpen(true);
              }}
              className="btn-primary"
              style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.85rem', padding: '0.55rem 1.25rem', width: 'auto' }}
            >
              <Sparkles size={16} />
              <span>Reactivate Staff Member</span>
            </button>
          )}
        </div>
      </header>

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

      {conflictWarning && (
        <div style={{
          background: 'rgba(245, 158, 11, 0.15)',
          border: '1px solid #F59E0B',
          padding: '0.85rem 1.25rem',
          borderRadius: '10px',
          color: '#FDE68A',
          display: 'flex',
          alignItems: 'flex-start',
          gap: '0.75rem'
        }}>
          <AlertTriangle size={20} color="#F59E0B" style={{ flexShrink: 0, marginTop: '2px' }} />
          <div>
            <strong style={{ display: 'block', marginBottom: '0.2rem' }}>State Machine Conflict Handled</strong>
            <span>{conflictWarning}</span>
          </div>
          <button onClick={() => setConflictWarning(null)} style={{ marginLeft: 'auto', background: 'transparent', border: 'none', color: '#FDE68A', cursor: 'pointer', fontWeight: 700 }}>✕</button>
        </div>
      )}

      {/* Grid: Profile Details & Allocations */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: '1.5rem' }}>
        {/* Personal & Employment Details Card */}
        <section className="glass-panel" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Briefcase size={18} color="var(--gold-glow)" />
              <h3 style={{ fontSize: '1.1rem', fontWeight: 700 }}>Employment Information</h3>
            </div>
            <button
              id="edit-employment-btn"
              onClick={() => {
                setModalError(null);
                setEditEmail(staff.email || '');
                setEditPhone(staff.phone || '');
                setEditMiddleName(staff.middleName || '');
                setEditDesignation(staff.designation || '');
                setEditDepartmentId(staff.departmentId || '');
                setIsEditModalOpen(true);
              }}
              className="btn-secondary"
              style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8rem', padding: '0.35rem 0.75rem', width: 'auto' }}
            >
              <Edit3 size={14} />
              <span>Edit Profile</span>
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', fontSize: '0.85rem' }}>
            <div>
              <span style={{ color: 'var(--text-secondary)', display: 'block', fontSize: '0.75rem' }}>Staff Number (Immutable)</span>
              <strong style={{ fontFamily: 'monospace', color: 'var(--gold-glow)', fontSize: '0.95rem' }}>{staff.staffNumber}</strong>
            </div>

            <div>
              <span style={{ color: 'var(--text-secondary)', display: 'block', fontSize: '0.75rem' }}>Employment Status</span>
              {getStatusBadge(staff.status)}
            </div>

            <div>
              <span style={{ color: 'var(--text-secondary)', display: 'block', fontSize: '0.75rem' }}>Staff Type</span>
              <strong style={{ color: 'var(--text-primary)' }}>{staff.staffType}</strong>
            </div>

            <div>
              <span style={{ color: 'var(--text-secondary)', display: 'block', fontSize: '0.75rem' }}>Employment Cycle</span>
              <strong style={{ color: 'var(--text-primary)' }}>Cycle {staff.currentCycle}</strong>
            </div>

            <div>
              <span style={{ color: 'var(--text-secondary)', display: 'block', fontSize: '0.75rem' }}>Job Designation</span>
              <strong style={{ color: 'var(--text-primary)' }}>{staff.designation || 'Not Assigned'}</strong>
            </div>

            <div>
              <span style={{ color: 'var(--text-secondary)', display: 'block', fontSize: '0.75rem' }}>Department</span>
              {staff.department ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', marginTop: '2px' }}>
                  <strong style={{ color: 'var(--text-primary)' }}>{staff.department.name}</strong>
                  {staff.department.code && <span style={{ fontFamily: 'monospace', fontSize: '0.75rem', color: 'var(--gold-glow)' }}>({staff.department.code})</span>}
                  {staff.department.status === 'ARCHIVED' && (
                    <span style={{
                      fontSize: '0.68rem',
                      padding: '1px 5px',
                      borderRadius: '4px',
                      background: 'rgba(245, 158, 11, 0.15)',
                      color: 'var(--gold-glow)',
                      border: '1px solid rgba(245, 158, 11, 0.3)'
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
              <span style={{ color: 'var(--text-secondary)', display: 'block', fontSize: '0.75rem' }}>Joining Date</span>
              <span style={{ color: 'var(--text-primary)' }}>{new Date(staff.joiningDate).toLocaleDateString()}</span>
            </div>

            <div>
              <span style={{ color: 'var(--text-secondary)', display: 'block', fontSize: '0.75rem' }}>Date of Birth</span>
              <span style={{ color: 'var(--text-primary)' }}>{new Date(staff.dateOfBirth).toLocaleDateString()} ({staff.gender})</span>
            </div>

            {staff.exitDate && (
              <div style={{ gridColumn: 'span 2' }}>
                <span style={{ color: 'var(--danger-text)', display: 'block', fontSize: '0.75rem' }}>Official Exit Date</span>
                <strong style={{ color: 'var(--danger-text)' }}>{new Date(staff.exitDate).toLocaleDateString()}</strong>
              </div>
            )}
          </div>

          <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.5rem', fontSize: '0.85rem' }}>
            <span style={{ color: 'var(--text-secondary)', fontSize: '0.75rem', fontWeight: 600 }}>Contact Information</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-primary)' }}>
              <Mail size={14} color="var(--text-muted)" />
              <span>{staff.email || 'No official email provided'}</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-primary)' }}>
              <Phone size={14} color="var(--text-muted)" />
              <span>{staff.phone || 'No phone number provided'}</span>
            </div>
          </div>
        </section>

        {/* Campus Allocations Card */}
        <section className="glass-panel" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.75rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <MapPin size={18} color="var(--teal-accent)" />
              <h3 style={{ fontSize: '1.1rem', fontWeight: 700 }}>Campus Allocations</h3>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                id="reassign-campus-btn"
                onClick={() => {
                  setModalError(null);
                  setIsReassignCampusModalOpen(true);
                }}
                className="btn-secondary"
                style={{ fontSize: '0.75rem', padding: '0.35rem 0.65rem' }}
              >
                Reassign Primary
              </button>
              <button
                id="add-allocation-btn"
                onClick={() => {
                  setModalError(null);
                  setIsAddAllocationModalOpen(true);
                }}
                className="btn-secondary"
                style={{ fontSize: '0.75rem', padding: '0.35rem 0.65rem' }}
              >
                <Plus size={13} />
                <span>Add Secondary</span>
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {/* Primary Campus Display */}
            <div style={{
              padding: '0.85rem 1rem',
              borderRadius: '8px',
              background: 'linear-gradient(135deg, rgba(20, 184, 166, 0.12) 0%, rgba(13, 148, 136, 0.05) 100%)',
              border: '1px solid rgba(20, 184, 166, 0.3)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center'
            }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span style={{ fontSize: '0.7rem', padding: '2px 6px', borderRadius: '4px', background: 'var(--teal-primary)', color: '#FFFFFF', fontWeight: 700 }}>PRIMARY CAMPUS</span>
                  <strong style={{ fontSize: '0.95rem' }}>{staff.primaryCampus?.name || 'Assigned Campus'}</strong>
                </div>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.75rem', marginTop: '0.2rem' }}>
                  Code: {staff.primaryCampus?.code || '—'}
                </p>
              </div>
              <CheckCircle2 size={18} color="var(--teal-accent)" />
            </div>

            {/* Secondary Allocations */}
            {staff.campusAllocations.filter(a => !a.isPrimary).length === 0 ? (
              <p style={{ color: 'var(--text-muted)', fontSize: '0.8rem', fontStyle: 'italic', padding: '0.5rem 0' }}>
                No secondary campus allocations assigned. Staff member is dedicated solely to primary campus.
              </p>
            ) : (
              staff.campusAllocations.filter(a => !a.isPrimary).map((alloc) => (
                <div
                  key={alloc.id}
                  style={{
                    padding: '0.75rem 1rem',
                    borderRadius: '8px',
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-subtle)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center'
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <span style={{ fontSize: '0.7rem', padding: '2px 6px', borderRadius: '4px', background: 'rgba(255, 255, 255, 0.08)', color: 'var(--text-secondary)' }}>SECONDARY</span>
                      <strong style={{ fontSize: '0.9rem' }}>{alloc.campus?.name}</strong>
                    </div>
                    <p style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginTop: '0.15rem' }}>
                      {alloc.roleTitle || 'Secondary Assignment'} • Allocated {new Date(alloc.allocatedAt).toLocaleDateString()}
                    </p>
                  </div>
                  <button
                    onClick={() => handleRemoveAllocation(alloc.campusId)}
                    title="Remove secondary allocation"
                    style={{ background: 'transparent', border: 'none', color: 'var(--danger-text)', cursor: 'pointer', padding: '0.25rem' }}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))
            )}
          </div>
        </section>

        {/* User Account Link Card */}
        <section className="glass-panel" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.75rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Link2 size={18} color="var(--gold-glow)" />
              <h3 style={{ fontSize: '1.1rem', fontWeight: 700 }}>Linked User Account</h3>
            </div>
            {staff.userId ? (
              <button
                id="unlink-user-btn"
                onClick={() => setIsUnlinkConfirmOpen(true)}
                className="btn-secondary"
                style={{ fontSize: '0.75rem', padding: '0.35rem 0.65rem', color: 'var(--danger-text)', borderColor: 'var(--danger)' }}
              >
                <Unlink size={13} />
                <span>Unlink Account</span>
              </button>
            ) : (
              <button
                id="link-user-btn"
                onClick={() => {
                  setModalError(null);
                  setIsLinkUserModalOpen(true);
                }}
                className="btn-secondary"
                style={{ fontSize: '0.75rem', padding: '0.35rem 0.65rem', color: 'var(--gold-glow)', borderColor: 'var(--gold-glow)' }}
              >
                <Link2 size={13} />
                <span>Link User</span>
              </button>
            )}
          </div>

          {staff.userId && staff.user ? (
            <div style={{
              padding: '1rem',
              borderRadius: '8px',
              background: 'rgba(217, 119, 6, 0.08)',
              border: '1px solid rgba(217, 119, 6, 0.25)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.5rem',
              fontSize: '0.85rem'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <CheckCircle2 size={16} color="var(--gold-glow)" />
                <strong>{staff.user.firstName} {staff.user.lastName}</strong>
                <span style={{ fontSize: '0.72rem', padding: '2px 6px', borderRadius: '4px', background: 'rgba(245, 158, 11, 0.2)', color: '#FDE68A' }}>
                  {staff.user.platformRole}
                </span>
              </div>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem' }}>
                Email: {staff.user.email}
              </p>
              <p style={{ color: 'var(--text-muted)', fontSize: '0.75rem', fontFamily: 'monospace' }}>
                User ID: {staff.userId}
              </p>
            </div>
          ) : (
            <div style={{ padding: '1rem 0', color: 'var(--text-muted)', fontSize: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <p>No platform user login bound to this staff profile.</p>
              <p style={{ fontSize: '0.75rem' }}>
                Linking a user enables authentication and dashboard portal access. Target user must be an active, non-suspended account belonging to this organization with authorized school access.
              </p>
            </div>
          )}
        </section>

        {/* Lifecycle Event History Timeline Card */}
        <section className="glass-panel" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.75rem' }}>
            <History size={18} color="var(--gold-glow)" />
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700 }}>Durable Lifecycle History</h3>
          </div>

          {history.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', fontStyle: 'italic' }}>
              No history records logged yet.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              {history.map((h, idx) => (
                <div
                  key={h.id || idx}
                  style={{
                    padding: '0.85rem 1rem',
                    borderRadius: '8px',
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-subtle)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.35rem',
                    fontSize: '0.85rem'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      {getGenreBadge(h.metadata?.genre)}
                      <strong style={{ fontSize: '0.88rem' }}>
                        {h.previousStatus ? `${h.previousStatus} → ` : ''}{h.newStatus}
                      </strong>
                    </div>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      {new Date(h.effectiveDate).toLocaleDateString()} (Cycle {h.cycle})
                    </span>
                  </div>

                  {h.reason && (
                    <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', fontStyle: 'italic' }}>
                      &ldquo;{h.reason}&rdquo;
                    </p>
                  )}

                  {h.changedByUser && (
                    <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                      Authorized by: {h.changedByUser.firstName} {h.changedByUser.lastName}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Edit Profile Modal */}
      {isEditModalOpen && (
        <div className="modal-overlay">
          <div className="glass-panel modal-dialog" style={{ maxWidth: '520px' }}>
            <h3 style={{ fontSize: '1.2rem', fontWeight: 700 }}>Edit Staff Profile</h3>
            {modalError && <div style={{ color: '#F87171', fontSize: '0.85rem' }}>{modalError}</div>}
            <form onSubmit={handleUpdateProfile} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Official Email</label>
                <input
                  type="email"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  style={{ width: '100%', padding: '0.6rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', marginTop: '0.25rem' }}
                />
              </div>

              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Contact Phone</label>
                <input
                  type="tel"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  style={{ width: '100%', padding: '0.6rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', marginTop: '0.25rem' }}
                />
              </div>

              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Middle Name</label>
                <input
                  type="text"
                  value={editMiddleName}
                  onChange={(e) => setEditMiddleName(e.target.value)}
                  style={{ width: '100%', padding: '0.6rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', marginTop: '0.25rem' }}
                />
              </div>

              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Job Designation</label>
                <input
                  id="edit-designation-input"
                  type="text"
                  value={editDesignation}
                  onChange={(e) => setEditDesignation(e.target.value)}
                  placeholder="e.g. Head of Science, Senior Teacher..."
                  style={{ width: '100%', padding: '0.6rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', marginTop: '0.25rem' }}
                />
              </div>

              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Organizational Department</label>
                <select
                  id="edit-department-select"
                  value={editDepartmentId}
                  onChange={(e) => setEditDepartmentId(e.target.value)}
                  style={{ width: '100%', padding: '0.6rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', marginTop: '0.25rem' }}
                >
                  <option value="">(No Department / Clear Assignment)</option>
                  {staff.department && staff.department.status === 'ARCHIVED' && (
                    <option value={staff.department.id}>
                      [Current] {staff.department.name} (Archived)
                    </option>
                  )}
                  {departments
                    .filter((d) => d.status === 'ACTIVE' && (!staff.department || d.id !== staff.department.id))
                    .map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name} {d.code ? `(${d.code})` : ''}
                      </option>
                    ))}
                  {staff.department && staff.department.status === 'ACTIVE' && (
                    <option value={staff.department.id}>
                      {staff.department.name} {staff.department.code ? `(${staff.department.code})` : ''} (Current)
                    </option>
                  )}
                </select>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1rem' }}>
                <button type="button" onClick={() => setIsEditModalOpen(false)} className="btn-secondary" style={{ width: 'auto' }}>Cancel</button>
                <button id="save-edit-profile-btn" type="submit" disabled={isSubmitting} className="btn-primary" style={{ width: 'auto' }}>
                  {isSubmitting ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Change Status Modal (OCC Protected) */}
      {isStatusModalOpen && (
        <div className="modal-overlay">
          <div className="glass-panel modal-dialog" style={{ maxWidth: '540px' }}>
            <h3 style={{ fontSize: '1.2rem', fontWeight: 700 }}>Update Employment Status</h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Current Status: <strong>{staff.status}</strong>. Transitions are governed by the statutory lifecycle state machine.
            </p>
            {modalError && <div style={{ color: '#F87171', fontSize: '0.85rem' }}>{modalError}</div>}
            <form onSubmit={handleStatusChange} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Target Status *</label>
                <select
                  id="target-status-select"
                  value={nextStatus}
                  onChange={(e) => setNextStatus(e.target.value)}
                  style={{ width: '100%', padding: '0.6rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', marginTop: '0.25rem' }}
                >
                  {allowedTransitions.map((t) => (
                    <option key={t.status} value={t.status}>{t.label} ({t.status})</option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  Reason / Justification {(nextStatus === 'SUSPENDED' || nextStatus === 'TERMINATED') ? '* (Min 5 chars)' : ''}
                </label>
                <textarea
                  id="status-reason-input"
                  rows={3}
                  value={statusReason}
                  onChange={(e) => setStatusReason(e.target.value)}
                  placeholder="Mandatory justification for audit log..."
                  style={{ width: '100%', padding: '0.6rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', marginTop: '0.25rem' }}
                />
              </div>

              {(nextStatus === 'TERMINATED' || nextStatus === 'RESIGNED') && (
                <div>
                  <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Official Exit Date *</label>
                  <input
                    id="status-exit-date"
                    type="date"
                    required
                    value={statusExitDate}
                    onChange={(e) => setStatusExitDate(e.target.value)}
                    style={{ width: '100%', padding: '0.6rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', marginTop: '0.25rem' }}
                  />
                </div>
              )}

              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Effective Date</label>
                <input
                  type="date"
                  value={statusEffectiveDate}
                  onChange={(e) => setStatusEffectiveDate(e.target.value)}
                  style={{ width: '100%', padding: '0.6rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', marginTop: '0.25rem' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1rem' }}>
                <button type="button" onClick={() => setIsStatusModalOpen(false)} className="btn-secondary" style={{ width: 'auto' }}>Cancel</button>
                <button id="submit-status-btn" type="submit" disabled={isSubmitting} className="btn-primary" style={{ width: 'auto' }}>
                  {isSubmitting ? 'Updating...' : 'Confirm Status Change'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reactivate Staff Modal (OCC Protected) */}
      {isReactivateModalOpen && (
        <div className="modal-overlay">
          <div className="glass-panel modal-dialog" style={{ maxWidth: '540px' }}>
            <h3 style={{ fontSize: '1.2rem', fontWeight: 700 }}>Reactivate Exited Staff Member</h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Reinstates staff member from <strong>{staff.status}</strong> into <strong>ACTIVE</strong> duty, advancing employment cycle from <strong>{staff.currentCycle}</strong> to <strong>{staff.currentCycle + 1}</strong> and clearing the exit date.
            </p>
            {modalError && <div style={{ color: '#F87171', fontSize: '0.85rem' }}>{modalError}</div>}
            <form onSubmit={handleReactivate} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Statutory Reactivation Reason * (Min 10 chars)</label>
                <textarea
                  id="reactivate-reason-input"
                  required
                  rows={3}
                  value={reactivateReason}
                  onChange={(e) => setReactivateReason(e.target.value)}
                  placeholder="Detail the authoritative justification for reinstating this staff member..."
                  style={{ width: '100%', padding: '0.6rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', marginTop: '0.25rem' }}
                />
              </div>

              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Effective Date</label>
                <input
                  type="date"
                  value={reactivateEffectiveDate}
                  onChange={(e) => setReactivateEffectiveDate(e.target.value)}
                  style={{ width: '100%', padding: '0.6rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', marginTop: '0.25rem' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1rem' }}>
                <button type="button" onClick={() => setIsReactivateModalOpen(false)} className="btn-secondary" style={{ width: 'auto' }}>Cancel</button>
                <button id="submit-reactivate-btn" type="submit" disabled={isSubmitting} className="btn-primary" style={{ width: 'auto' }}>
                  {isSubmitting ? 'Reactivating...' : 'Reactivate to Next Cycle'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reassign Primary Campus Modal */}
      {isReassignCampusModalOpen && (
        <div className="modal-overlay">
          <div className="glass-panel modal-dialog" style={{ maxWidth: '480px' }}>
            <h3 style={{ fontSize: '1.2rem', fontWeight: 700 }}>Reassign Primary Campus</h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Select a new primary campus. The current primary campus will automatically be demoted to secondary allocation status.
            </p>
            {modalError && <div style={{ color: '#F87171', fontSize: '0.85rem' }}>{modalError}</div>}
            <form onSubmit={handleReassignCampus} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Target Primary Campus *</label>
                <select
                  id="reassign-campus-select"
                  required
                  value={reassignCampusId}
                  onChange={(e) => setReassignCampusId(e.target.value)}
                  style={{ width: '100%', padding: '0.6rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', marginTop: '0.25rem' }}
                >
                  <option value="">Select Campus...</option>
                  {campuses.filter(c => c.id !== staff.primaryCampusId).map((c) => (
                    <option key={c.id} value={c.id}>{c.name} ({c.code})</option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1rem' }}>
                <button type="button" onClick={() => setIsReassignCampusModalOpen(false)} className="btn-secondary" style={{ width: 'auto' }}>Cancel</button>
                <button id="submit-reassign-btn" type="submit" disabled={isSubmitting} className="btn-primary" style={{ width: 'auto' }}>
                  {isSubmitting ? 'Reassigning...' : 'Confirm Reassignment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Secondary Allocation Modal */}
      {isAddAllocationModalOpen && (
        <div className="modal-overlay">
          <div className="glass-panel modal-dialog" style={{ maxWidth: '480px' }}>
            <h3 style={{ fontSize: '1.2rem', fontWeight: 700 }}>Add Secondary Campus Allocation</h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Assign staff member to teach or operate at an additional campus within this school.
            </p>
            {modalError && <div style={{ color: '#F87171', fontSize: '0.85rem' }}>{modalError}</div>}
            <form onSubmit={handleAddAllocation} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Campus *</label>
                <select
                  id="add-allocation-campus-select"
                  required
                  value={allocateCampusId}
                  onChange={(e) => setAllocateCampusId(e.target.value)}
                  style={{ width: '100%', padding: '0.6rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', marginTop: '0.25rem' }}
                >
                  <option value="">Select Campus...</option>
                  {campuses.filter(c => !staff.campusAllocations.some(a => a.campusId === c.id)).map((c) => (
                    <option key={c.id} value={c.id}>{c.name} ({c.code})</option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Secondary Role Title</label>
                <input
                  type="text"
                  placeholder="e.g. Visiting Math Specialist"
                  value={allocateRoleTitle}
                  onChange={(e) => setAllocateRoleTitle(e.target.value)}
                  style={{ width: '100%', padding: '0.6rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', marginTop: '0.25rem' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1rem' }}>
                <button type="button" onClick={() => setIsAddAllocationModalOpen(false)} className="btn-secondary" style={{ width: 'auto' }}>Cancel</button>
                <button id="submit-allocation-btn" type="submit" disabled={isSubmitting} className="btn-primary" style={{ width: 'auto' }}>
                  {isSubmitting ? 'Allocating...' : 'Add Allocation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Link User Modal */}
      {isLinkUserModalOpen && (
        <div className="modal-overlay">
          <div className="glass-panel modal-dialog" style={{ maxWidth: '500px' }}>
            <h3 style={{ fontSize: '1.2rem', fontWeight: 700 }}>Link User Login Account</h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Enter the target User UUID. User must belong to this tenant, possess authorized school access, and not be currently bound to any other staff profile.
            </p>
            {modalError && <div style={{ color: '#F87171', fontSize: '0.85rem' }}>{modalError}</div>}
            <form onSubmit={handleLinkUser} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>User Account ID (UUID) *</label>
                <input
                  id="target-user-id-input"
                  required
                  type="text"
                  placeholder="00000000-0000-0000-0000-000000000000"
                  value={targetUserId}
                  onChange={(e) => setTargetUserId(e.target.value)}
                  style={{ width: '100%', padding: '0.6rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', marginTop: '0.25rem', fontFamily: 'monospace' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1rem' }}>
                <button type="button" onClick={() => setIsLinkUserModalOpen(false)} className="btn-secondary" style={{ width: 'auto' }}>Cancel</button>
                <button id="submit-link-user-btn" type="submit" disabled={isSubmitting} className="btn-primary" style={{ width: 'auto' }}>
                  {isSubmitting ? 'Linking...' : 'Bind User Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Unlink User Confirmation Modal */}
      {isUnlinkConfirmOpen && (
        <div className="modal-overlay">
          <div className="glass-panel modal-dialog" style={{ maxWidth: '440px' }}>
            <h3 style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--danger-text)' }}>Unlink User Account?</h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Are you sure you want to decouple this user account from the staff profile? The staff member record will remain intact, but portal login association will be severed.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1rem' }}>
              <button type="button" onClick={() => setIsUnlinkConfirmOpen(false)} className="btn-secondary" style={{ width: 'auto' }}>Cancel</button>
              <button id="confirm-unlink-btn" onClick={handleUnlinkUser} disabled={isSubmitting} className="btn-primary" style={{ width: 'auto', background: 'var(--danger)' }}>
                {isSubmitting ? 'Unlinking...' : 'Confirm Unlink'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

export default function StaffDetailPage() {
  return (
    <Suspense fallback={<div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>Loading Staff Profile...</div>}>
      <StaffDetailContent />
    </Suspense>
  );
}
