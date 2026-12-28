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
  Phone,
  Mail,
  UserCheck,
  HeartHandshake,
  Layers,
  ArrowRight,
  X,
  Copy,
  ExternalLink,
  Clock,
  KeyRound,
  GraduationCap,
  UserMinus,
  Edit3,
  Save
} from 'lucide-react';

type TabType = 'students' | 'guardians';

interface GuardianPortalStatus {
  state: 'ACTIVE' | 'INACTIVE_PLACEHOLDER' | 'INVITATION_PENDING' | 'NOT_ACTIVATED' | 'INVITATION_EXPIRED' | 'INVITATION_REVOKED';
  label: string;
  badgeStyle: {
    bg: string;
    color: string;
    border: string;
  };
  icon: 'active' | 'placeholder' | 'pending' | 'expired' | 'revoked' | 'none';
}

function getGuardianPortalStatus(guardian?: {
  user?: { id?: string; isActive?: boolean } | null;
  latestInvitation?: { status?: string; expiresAt?: string | Date } | null;
  pendingInvitation?: { status?: string; expiresAt?: string | Date } | null;
} | null): GuardianPortalStatus {
  if (!guardian) {
    return {
      state: 'NOT_ACTIVATED',
      label: 'Not Activated',
      badgeStyle: {
        bg: 'rgba(148, 163, 184, 0.15)',
        color: '#94A3B8',
        border: '1px solid rgba(148, 163, 184, 0.3)',
      },
      icon: 'none',
    };
  }

  // 1. Active User Account
  if (guardian.user && guardian.user.isActive) {
    return {
      state: 'ACTIVE',
      label: 'Active',
      badgeStyle: {
        bg: 'rgba(16, 185, 129, 0.15)',
        color: '#34D399',
        border: '1px solid rgba(16, 185, 129, 0.3)',
      },
      icon: 'active',
    };
  }

  // 2. Inactive Synthetic User (Placeholder)
  if (guardian.user && !guardian.user.isActive) {
    return {
      state: 'INACTIVE_PLACEHOLDER',
      label: 'Inactive Placeholder',
      badgeStyle: {
        bg: 'rgba(239, 68, 68, 0.15)',
        color: '#F87171',
        border: '1px solid rgba(239, 68, 68, 0.3)',
      },
      icon: 'placeholder',
    };
  }

  // 3. Invitation evaluation
  const invite = guardian.latestInvitation || guardian.pendingInvitation;
  if (invite) {
    if (invite.status === 'ACCEPTED') {
      return {
        state: 'ACTIVE',
        label: 'Active',
        badgeStyle: {
          bg: 'rgba(16, 185, 129, 0.15)',
          color: '#34D399',
          border: '1px solid rgba(16, 185, 129, 0.3)',
        },
        icon: 'active',
      };
    }
    if (invite.status === 'REVOKED') {
      return {
        state: 'INVITATION_REVOKED',
        label: 'Invitation Revoked',
        badgeStyle: {
          bg: 'rgba(148, 163, 184, 0.15)',
          color: '#94A3B8',
          border: '1px solid rgba(148, 163, 184, 0.3)',
        },
        icon: 'revoked',
      };
    }
    const isExpired =
      invite.status === 'EXPIRED' ||
      (invite.expiresAt && new Date(invite.expiresAt).getTime() < Date.now());
    if (isExpired) {
      return {
        state: 'INVITATION_EXPIRED',
        label: 'Invitation Expired',
        badgeStyle: {
          bg: 'rgba(239, 68, 68, 0.15)',
          color: '#F87171',
          border: '1px solid rgba(239, 68, 68, 0.3)',
        },
        icon: 'expired',
      };
    }
    if (invite.status === 'PENDING') {
      return {
        state: 'INVITATION_PENDING',
        label: 'Invitation Pending',
        badgeStyle: {
          bg: 'rgba(245, 158, 11, 0.15)',
          color: '#FBBF24',
          border: '1px solid rgba(245, 158, 11, 0.3)',
        },
        icon: 'pending',
      };
    }
  }

  // 4. Default: No account and no active invitation
  return {
    state: 'NOT_ACTIVATED',
    label: 'Not Activated',
    badgeStyle: {
      bg: 'rgba(148, 163, 184, 0.15)',
      color: '#94A3B8',
      border: '1px solid rgba(148, 163, 184, 0.3)',
    },
    icon: 'none',
  };
}

function StudentsDirectoryContent() {
  const { user, workspaces, activeWorkspace, isLoading, isAuthenticated, isReadOnlySupportMode } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const querySchoolId = searchParams.get('schoolId');

  const [activeTab, setActiveTab] = useState<TabType>('students');
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>('');
  const [selectedCampusId, setSelectedCampusId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');

  // Data states
  const [students, setStudents] = useState<any[]>([]);
  const [guardians, setGuardians] = useState<any[]>([]);
  const [campuses, setCampuses] = useState<any[]>([]);
  const [classes, setClasses] = useState<any[]>([]);
  const [academicYears, setAcademicYears] = useState<any[]>([]);
  const [totalStudents, setTotalStudents] = useState(0);
  const [totalGuardians, setTotalGuardians] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(10);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Modals
  const [isStudentModalOpen, setIsStudentModalOpen] = useState(false);
  const [isGuardianModalOpen, setIsGuardianModalOpen] = useState(false);

  // Student Form
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [gender, setGender] = useState('MALE');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [admissionDate, setAdmissionDate] = useState('2026-09-01');
  const [nationality, setNationality] = useState('Nigerian');
  const [formCampusId, setFormCampusId] = useState('');
  const [formYearId, setFormYearId] = useState('');
  const [formClassId, setFormClassId] = useState('');
  const [formArmId, setFormArmId] = useState('');
  const [formSubjectGroupId, setFormSubjectGroupId] = useState('');
  const [formRequiresPathway, setFormRequiresPathway] = useState(false);
  const [pathwayGroups, setPathwayGroups] = useState<Array<{ id: string; name: string; code: string; status: string }>>([]);
  const [pathwayConfigLoading, setPathwayConfigLoading] = useState(false);

  useEffect(() => {
    setFormSubjectGroupId('');
    if (!selectedSchoolId || !formYearId || !formClassId) {
      setFormRequiresPathway(false);
      return;
    }
    let cancelled = false;
    setPathwayConfigLoading(true);
    Promise.all([
      apiFetch<{ requiresPathway?: boolean }>(
        `api/v1/students/pathways/class-config?schoolId=${encodeURIComponent(selectedSchoolId)}&academicYearId=${encodeURIComponent(formYearId)}&classId=${encodeURIComponent(formClassId)}`
      ),
      apiFetch<Array<{ id: string; name: string; code: string; status: string }>>(
        `api/v1/class-curriculum/subject-groups?schoolId=${encodeURIComponent(selectedSchoolId)}`
      ),
    ])
      .then(([cfgRes, grpRes]) => {
        if (cancelled) return;
        setFormRequiresPathway(Boolean(cfgRes.success && cfgRes.data?.requiresPathway));
        if (grpRes.success && Array.isArray(grpRes.data)) {
          setPathwayGroups(grpRes.data.filter((g) => g.status === 'ACTIVE'));
        }
      })
      .catch(() => {
        if (!cancelled) setFormRequiresPathway(false);
      })
      .finally(() => {
        if (!cancelled) setPathwayConfigLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedSchoolId, formYearId, formClassId]);

  // Guardian Form
  const [guardianFirstName, setGuardianFirstName] = useState('');
  const [guardianLastName, setGuardianLastName] = useState('');
  const [guardianEmail, setGuardianEmail] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [guardianAddress, setGuardianAddress] = useState('');
  const [guardianOccupation, setGuardianOccupation] = useState('');

  // Guardian Details Drawer State
  const [selectedGuardianDetail, setSelectedGuardianDetail] = useState<any | null>(null);
  const [isGuardianDrawerOpen, setIsGuardianDrawerOpen] = useState(false);
  const [loadingGuardianDetail, setLoadingGuardianDetail] = useState(false);
  const [guardianDrawerError, setGuardianDrawerError] = useState<string | null>(null);
  const [isIssuingInvite, setIsIssuingInvite] = useState(false);
  const [inviteSuccessData, setInviteSuccessData] = useState<any | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [isUnlinkConfirmOpen, setIsUnlinkConfirmOpen] = useState(false);
  const [isUnlinking, setIsUnlinking] = useState(false);
  const [unlinkSuccessMsg, setUnlinkSuccessMsg] = useState<string | null>(null);
  const [unlinkErrorMsg, setUnlinkErrorMsg] = useState<string | null>(null);

  // Guardian Edit Profile State
  const [isEditingGuardianProfile, setIsEditingGuardianProfile] = useState(false);
  const [editFirstName, setEditFirstName] = useState('');
  const [editLastName, setEditLastName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editOccupation, setEditOccupation] = useState('');
  const [isSavingGuardianProfile, setIsSavingGuardianProfile] = useState(false);
  const [editGuardianError, setEditGuardianError] = useState<string | null>(null);
  const [editGuardianSuccess, setEditGuardianSuccess] = useState<string | null>(null);

  // Discover available schools for current user
  const availableSchools = React.useMemo(() => {
    const list: { id: string; name: string; code: string }[] = [];
    for (const ws of workspaces) {
      if (ws.type === 'TENANT') {
        const tw = ws as TenantWorkspace;
        for (const s of tw.schools) {
          if (!list.some(item => item.id === s.schoolId)) {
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
      const res = await apiFetch<any>(`/api/v1/academics/campuses?schoolId=${schoolId}`);
      if (res.success) {
        setCampuses(res.data);
      }
    } catch {
      // Ignore campus load error if not authorized
    }
  }, []);

  // Fetch Students
  const loadStudents = useCallback(async (schoolId: string, pageNum: number, search: string, campus: string, limitNum: number) => {
    if (!schoolId) return;
    setLoading(true);
    setError(null);
    try {
      let url = `/api/v1/students?schoolId=${schoolId}&page=${pageNum}&limit=${limitNum}`;
      if (search) url += `&search=${encodeURIComponent(search)}`;
      if (campus) url += `&campusId=${campus}`;

      const res = await apiFetch<any>(url);
      if (res.success) {
        setStudents(res.data.items || []);
        setTotalStudents(res.data.total || 0);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load student directory');
    } finally {
      setLoading(false);
    }
  }, []);

  // Fetch Guardians
  const loadGuardians = useCallback(async (schoolId: string, pageNum: number, search: string, limitNum: number) => {
    if (!schoolId) return;
    setLoading(true);
    setError(null);
    try {
      let url = `/api/v1/students/guardians/search?schoolId=${schoolId}&page=${pageNum}&limit=${limitNum}`;
      if (search) url += `&search=${encodeURIComponent(search)}`;

      const res = await apiFetch<any>(url);
      if (res.success) {
        setGuardians(res.data.items || []);
        setTotalGuardians(res.data.total || 0);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load guardians directory');
    } finally {
      setLoading(false);
    }
  }, []);

  const openGuardianDetail = async (guardianId: string) => {
    setIsGuardianDrawerOpen(true);
    setLoadingGuardianDetail(true);
    setSelectedGuardianDetail(null);
    setGuardianDrawerError(null);
    setInviteSuccessData(null);
    setInviteError(null);
    setCopiedLink(false);
    setIsUnlinkConfirmOpen(false);
    setIsUnlinking(false);
    setUnlinkSuccessMsg(null);
    setUnlinkErrorMsg(null);

    try {
      const res = await apiFetch<any>(`/api/v1/students/guardians/${guardianId}?schoolId=${selectedSchoolId}`);
      if (res?.success && res.data) {
        setSelectedGuardianDetail(res.data);
      } else {
        setGuardianDrawerError('Guardian profile could not be loaded');
      }
    } catch (err: any) {
      setGuardianDrawerError(err.message || 'Failed to fetch guardian profile');
    } finally {
      setLoadingGuardianDetail(false);
    }
  };

  const refreshGuardianDetail = async (guardianId: string) => {
    try {
      const res = await apiFetch<any>(`/api/v1/students/guardians/${guardianId}?schoolId=${selectedSchoolId}`);
      if (res?.success && res.data) {
        setSelectedGuardianDetail(res.data);
      }
    } catch (_) {}
  };

  const handleUnlinkInactivePlaceholder = async (guardianId: string) => {
    setIsUnlinking(true);
    setUnlinkErrorMsg(null);
    setUnlinkSuccessMsg(null);
    try {
      const tenantId = (activeWorkspace as any)?.tenantId || (workspaces.find((w: any) => w.type === 'TENANT') as any)?.tenantId;
      const res = await apiFetch<any>('/api/v1/portal/admin/identities/unlink', {
        method: 'POST',
        body: JSON.stringify({
          tenantId,
          domainType: 'GUARDIAN',
          domainRecordId: guardianId,
          justificationReason: 'Administrator unlinked inactive synthetic placeholder to issue fresh onboarding invitation',
        }),
      });

      if (res?.success) {
        setUnlinkSuccessMsg('Inactive placeholder unlinked successfully. You may now issue a portal invitation.');
        setIsUnlinkConfirmOpen(false);
        // Refresh guardian details & list without resetting drawer state
        await refreshGuardianDetail(guardianId);
        if (selectedSchoolId) {
          loadGuardians(selectedSchoolId, page, debouncedSearch, pageSize);
        }
      } else {
        setUnlinkErrorMsg(res?.message || 'Failed to unlink identity');
      }
    } catch (err: any) {
      setUnlinkErrorMsg(err.message || 'Error unlinking inactive identity');
    } finally {
      setIsUnlinking(false);
    }
  };

  const handleIssuePortalInvitation = async (guardianId: string) => {
    setIsIssuingInvite(true);
    setInviteError(null);
    setInviteSuccessData(null);
    try {
      const tenantId = (activeWorkspace as any)?.tenantId || (workspaces.find((w: any) => w.type === 'TENANT') as any)?.tenantId;
      const res = await apiFetch<any>(`/api/v1/portal/admin/guardians/invite?tenantId=${tenantId || ''}`, {
        method: 'POST',
        body: JSON.stringify({
          guardianId,
          tenantId,
        }),
      });

      if (res?.success && res.data) {
        setInviteSuccessData(res.data);
        // Refresh guardian details without resetting drawer state or wiping inviteSuccessData
        await refreshGuardianDetail(guardianId);
        // Also refresh list so table updates status
        if (selectedSchoolId) {
          loadGuardians(selectedSchoolId, page, debouncedSearch, pageSize);
        }
      } else {
        setInviteError(res?.message || 'Failed to generate invitation');
      }
    } catch (err: any) {
      setInviteError(err.message || 'Error generating guardian invitation');
    } finally {
      setIsIssuingInvite(false);
    }
  };

  const startEditingGuardian = (guardian: any) => {
    setEditFirstName(guardian.firstName || '');
    setEditLastName(guardian.lastName || '');
    setEditEmail(guardian.email || '');
    setEditPhone(guardian.phone || '');
    setEditAddress(guardian.address || '');
    setEditOccupation(guardian.occupation || '');
    setEditGuardianError(null);
    setEditGuardianSuccess(null);
    setIsEditingGuardianProfile(true);
  };

  const cancelEditingGuardian = () => {
    setIsEditingGuardianProfile(false);
    setEditGuardianError(null);
  };

  const handleSaveGuardianProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGuardianDetail) return;
    setIsSavingGuardianProfile(true);
    setEditGuardianError(null);
    setEditGuardianSuccess(null);

    try {
      const res = await apiFetch<any>(`/api/v1/students/guardians/${selectedGuardianDetail.id}?schoolId=${selectedSchoolId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          firstName: editFirstName.trim(),
          lastName: editLastName.trim(),
          email: editEmail.trim(),
          phone: editPhone.trim(),
          address: editAddress.trim(),
          occupation: editOccupation.trim(),
        }),
      });

      if (res?.success) {
        setEditGuardianSuccess('Guardian profile updated successfully.');
        setIsEditingGuardianProfile(false);
        await refreshGuardianDetail(selectedGuardianDetail.id);
        if (selectedSchoolId) {
          loadGuardians(selectedSchoolId, page, debouncedSearch, pageSize);
        }
      } else {
        setEditGuardianError(res?.message || 'Failed to update guardian profile');
      }
    } catch (err: any) {
      setEditGuardianError(err.message || 'Error updating guardian profile');
    } finally {
      setIsSavingGuardianProfile(false);
    }
  };

  // Sync data load
  useEffect(() => {
    if (selectedSchoolId) {
      loadCampuses(selectedSchoolId);
      // Also load academic structures for placement dropdowns
      apiFetch<any[]>(`/api/v1/academics/years?schoolId=${selectedSchoolId}`).then(res => {
        if (res.success) {
          setAcademicYears(res.data || []);
          const cur = (res.data || []).find((y: any) => y.isCurrent) || (res.data || [])[0];
          if (cur) setFormYearId(cur.id);
        }
      }).catch(() => {});
      apiFetch<any[]>(`/api/v1/academics/classes?schoolId=${selectedSchoolId}&status=ACTIVE`).then(res => {
        if (res.success) {
          setClasses(res.data || []);
        }
      }).catch(() => {});

      if (activeTab === 'students') {
        loadStudents(selectedSchoolId, page, debouncedSearch, selectedCampusId, pageSize);
      } else {
        loadGuardians(selectedSchoolId, page, debouncedSearch, pageSize);
      }
    }
  }, [selectedSchoolId, selectedCampusId, activeTab, page, pageSize, debouncedSearch, loadCampuses, loadStudents, loadGuardians]);

  const handleRegisterStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    if (!firstName.trim() || !lastName.trim()) {
      setModalError('First and last name are required');
      return;
    }
    if (dateOfBirth && admissionDate && new Date(dateOfBirth) >= new Date(admissionDate)) {
      setModalError('Date of birth must be prior to admission date');
      return;
    }

    try {
      setIsSubmitting(true);
      const res = await apiFetch<any>(`/api/v1/students?schoolId=${selectedSchoolId}`, {
        method: 'POST',
        body: JSON.stringify({
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          middleName: middleName.trim() || undefined,
          gender,
          dateOfBirth: dateOfBirth ? new Date(dateOfBirth).toISOString() : undefined,
          admissionDate: admissionDate ? new Date(admissionDate).toISOString() : undefined,
          nationality: nationality.trim() || undefined,
          currentCampusId: formCampusId || undefined,
          enrollmentAcademicYearId: formClassId ? (formYearId || undefined) : undefined,
          enrollmentClassId: formClassId || undefined,
          subjectGroupId: formSubjectGroupId || undefined,
          enrollmentClassArmId: formArmId || undefined,
        }),
      });

      if (res.success) {
        setMessage(`Student registered successfully: ${res.data.studentNumber}`);
        setIsStudentModalOpen(false);
        setModalError(null);
        // Reset form
        setFirstName('');
        setLastName('');
        setMiddleName('');
        setDateOfBirth('');
        setFormCampusId('');
        setFormClassId('');
        setFormArmId('');
        loadStudents(selectedSchoolId, 1, debouncedSearch, selectedCampusId, pageSize);
        setTimeout(() => setMessage(null), 5000);
      }
    } catch (err: any) {
      setModalError(err.message || 'Failed to register student');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateGuardian = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    if (!guardianFirstName.trim() || !guardianLastName.trim()) {
      setModalError('First and last name are required');
      return;
    }

    try {
      setIsSubmitting(true);
      setWarning(null);
      const res = await apiFetch<any>(`/api/v1/students/guardians?schoolId=${selectedSchoolId}`, {
        method: 'POST',
        body: JSON.stringify({
          firstName: guardianFirstName.trim(),
          lastName: guardianLastName.trim(),
          email: guardianEmail.trim() || undefined,
          phone: guardianPhone.trim() || undefined,
          address: guardianAddress.trim() || undefined,
          occupation: guardianOccupation.trim() || undefined,
        }),
      });

      if (res.success) {
        if ((res as any).warning) {
          setWarning((res as any).warning.message || (res as any).warning);
        } else {
          setMessage('Guardian profile created successfully');
        }
        setIsGuardianModalOpen(false);
        setModalError(null);
        setGuardianFirstName('');
        setGuardianLastName('');
        setGuardianEmail('');
        setGuardianPhone('');
        setGuardianAddress('');
        setGuardianOccupation('');
        loadGuardians(selectedSchoolId, 1, debouncedSearch, pageSize);
        setTimeout(() => { setMessage(null); setWarning(null); }, 5000);
      }
    } catch (err: any) {
      setModalError(err.message || 'Failed to create guardian');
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
        <p style={{ color: 'var(--text-secondary)' }}>Loading student directory...</p>
      </main>
    );
  }

  return (
    <main style={{ minHeight: '100vh', padding: '2rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '2rem', maxWidth: '1150px', margin: '0 auto' }}>
      {/* Top Header */}
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '1.25rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <Link href="/dashboard" style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '40px',
            height: '40px',
            borderRadius: '10px',
            background: 'rgba(255, 255, 255, 0.05)',
            border: '1px solid var(--border-subtle)',
            color: 'var(--text-primary)'
          }}>
            <ArrowLeft size={18} />
          </Link>
          <div>
            <h1 style={{ fontSize: '1.45rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              Student & Guardian Directory
              <span style={{ fontSize: '0.75rem', padding: '2px 8px', borderRadius: '4px', background: 'rgba(20, 184, 166, 0.2)', color: '#5EEAD4', border: '1px solid rgba(20, 184, 166, 0.4)' }}>
                Step 5A
              </span>
            </h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Student admissions, sequential student numbers, and tenant family relationships
            </p>
          </div>
        </div>

        {/* School Filter Selector */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <School size={18} color="var(--gold-glow)" />
          <select
            id="school-select"
            className="select-field"
            value={selectedSchoolId}
            onChange={(e) => {
              const newSchoolId = e.target.value;
              setSelectedSchoolId(newSchoolId);
              setPage(1);
              router.push(`/dashboard/students?schoolId=${newSchoolId}`);
            }}
            style={{ fontWeight: 600 }}
          >
            {availableSchools.map((s: { id: string; name: string; code: string }) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.code})
              </option>
            ))}
          </select>
        </div>
      </header>

      {/* Notifications */}
      {message && (
        <div style={{ background: 'rgba(16, 185, 129, 0.15)', border: '1px solid #10B981', color: '#6EE7B7', padding: '0.75rem 1.25rem', borderRadius: '10px', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <CheckCircle2 size={18} />
          <span>{message}</span>
        </div>
      )}
      {warning && (
        <div style={{ background: 'rgba(245, 158, 11, 0.15)', border: '1px solid var(--gold-primary)', color: '#FDE68A', padding: '0.75rem 1.25rem', borderRadius: '10px', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <AlertCircle size={18} />
          <span>{warning}</span>
        </div>
      )}
      {error && (
        <div role="alert" aria-live="assertive" style={{ background: 'var(--danger-bg)', border: '1px solid var(--danger)', color: 'var(--danger-text)', padding: '0.75rem 1.25rem', borderRadius: '10px', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {/* Controls Bar */}
      <section style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        {/* Tab Pills */}
        <div style={{ display: 'flex', gap: '0.5rem', background: 'rgba(15, 39, 68, 0.4)', padding: '4px', borderRadius: '10px', border: '1px solid var(--border-subtle)' }}>
          <button
            id="tab-students-btn"
            onClick={() => { setActiveTab('students'); setPage(1); }}
            style={{
              padding: '0.5rem 1.25rem',
              borderRadius: '8px',
              fontSize: '0.85rem',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              cursor: 'pointer',
              border: 'none',
              background: activeTab === 'students' ? 'var(--teal-primary)' : 'transparent',
              color: activeTab === 'students' ? '#0A192F' : 'var(--text-secondary)'
            }}
          >
            <Users size={16} />
            <span>Students ({totalStudents})</span>
          </button>

          <button
            id="tab-guardians-btn"
            onClick={() => { setActiveTab('guardians'); setPage(1); }}
            style={{
              padding: '0.5rem 1.25rem',
              borderRadius: '8px',
              fontSize: '0.85rem',
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              cursor: 'pointer',
              border: 'none',
              background: activeTab === 'guardians' ? 'var(--teal-primary)' : 'transparent',
              color: activeTab === 'guardians' ? '#0A192F' : 'var(--text-secondary)'
            }}
          >
            <HeartHandshake size={16} />
            <span>Guardians ({totalGuardians})</span>
          </button>
        </div>

        {/* Search and Action Button */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          {/* Campus Filter for Students Tab */}
          {activeTab === 'students' && campuses.length > 0 && (
            <select
              id="filter-campus-select"
              className="select-field"
              value={selectedCampusId}
              onChange={(e) => { setSelectedCampusId(e.target.value); setPage(1); }}
              style={{ fontSize: '0.85rem', padding: '0.45rem 0.75rem' }}
            >
              <option value="">All Campuses</option>
              {campuses.map(c => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          )}

          {/* Search Box */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', background: 'var(--bg-card)', border: '1px solid var(--border-subtle)', borderRadius: '8px', padding: '0.4rem 0.75rem' }}>
            <Search size={16} color="var(--text-secondary)" />
            <input
              id="search-input"
              type="text"
              placeholder={activeTab === 'students' ? 'Search by name or student #...' : 'Search by name, phone, email...'}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{ background: 'transparent', border: 'none', color: 'var(--text-primary)', outline: 'none', fontSize: '0.85rem', width: '220px' }}
            />
          </div>

          {!isReadOnlySupportMode && (activeTab === 'students' ? (
            <button id="register-student-btn" onClick={() => { setModalError(null); setIsStudentModalOpen(true); }} className="btn-primary" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.5rem 1rem' }}>
              <UserPlus size={16} />
              <span>Register Student</span>
            </button>
          ) : (
            <button id="create-guardian-btn" onClick={() => { setModalError(null); setIsGuardianModalOpen(true); }} className="btn-primary" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.5rem 1rem' }}>
              <UserPlus size={16} />
              <span>New Guardian</span>
            </button>
          ))}
        </div>
      </section>

      {/* Main Table Content */}
      <section className="glass-panel" style={{ padding: '1.25rem', overflowX: 'auto' }}>
        {loading ? (
          <p style={{ color: 'var(--text-secondary)', padding: '2rem', textAlign: 'center' }}>Loading directory records...</p>
        ) : activeTab === 'students' ? (
          students.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-secondary)' }}>
              <Users size={36} color="var(--text-muted)" style={{ margin: '0 auto 1rem' }} />
              <p style={{ fontWeight: 600 }}>No students found for this school scope.</p>
              <p style={{ fontSize: '0.85rem', marginTop: '0.25rem' }}>Click "Register Student" to enroll the first student.</p>
            </div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-secondary)', fontSize: '0.8rem', textTransform: 'uppercase' }}>
                  <th style={{ padding: '0.75rem 1rem' }}>Student #</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Full Name</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Gender</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Campus</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Status</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Admission Date</th>
                  <th style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {students.map((s: any) => (
                  <tr key={s.id} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.05)', fontSize: '0.9rem' }}>
                    <td style={{ padding: '0.85rem 1rem', fontFamily: 'monospace', fontWeight: 700, color: '#FDE68A' }}>
                      {s.studentNumber}
                    </td>
                    <td style={{ padding: '0.85rem 1rem', fontWeight: 600 }}>
                      <Link href={`/dashboard/students/${s.id}?schoolId=${s.schoolId}`} style={{ color: 'var(--text-primary)', textDecoration: 'none' }} className="hover:underline">
                        {s.firstName} {s.middleName ? `${s.middleName} ` : ''}{s.lastName}
                      </Link>
                    </td>
                    <td style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>{s.gender}</td>
                    <td style={{ padding: '0.85rem 1rem' }}>
                      {s.currentCampus ? (
                        <span style={{ fontSize: '0.75rem', padding: '2px 8px', borderRadius: '4px', background: 'rgba(59, 130, 246, 0.15)', color: '#93C5FD', border: '1px solid rgba(59, 130, 246, 0.3)' }}>
                          {s.currentCampus.name}
                        </span>
                      ) : (
                        <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>Unassigned</span>
                      )}
                    </td>
                    <td style={{ padding: '0.85rem 1rem' }}>
                      <span style={{
                        fontSize: '0.75rem',
                        padding: '2px 8px',
                        borderRadius: '4px',
                        fontWeight: 700,
                        background: s.status === 'ACTIVE' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                        color: s.status === 'ACTIVE' ? '#6EE7B7' : '#FCA5A5',
                        border: '1px solid currentColor'
                      }}>
                        {s.status}
                      </span>
                    </td>
                    <td style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>
                      {new Date(s.admissionDate).toLocaleDateString()}
                    </td>
                    <td style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>
                      <Link
                        href={`/dashboard/students/${s.id}?schoolId=${s.schoolId}`}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          fontSize: '0.8rem',
                          fontWeight: 700,
                          padding: '0.35rem 0.75rem',
                          borderRadius: '6px',
                          background: 'rgba(20, 184, 166, 0.15)',
                          color: '#5EEAD4',
                          border: '1px solid rgba(20, 184, 166, 0.3)',
                          textDecoration: 'none'
                        }}
                      >
                        <span>Profile</span>
                        <ChevronRight size={14} />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        ) : (
          guardians.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--text-secondary)' }}>
              <HeartHandshake size={36} color="var(--text-muted)" style={{ margin: '0 auto 1rem' }} />
              <p style={{ fontWeight: 600 }}>No guardians found in this tenant directory.</p>
            </div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-secondary)', fontSize: '0.8rem', textTransform: 'uppercase' }}>
                  <th style={{ padding: '0.75rem 1rem' }}>Guardian Name</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Phone</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Email</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Occupation</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Linked Children</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Portal Access</th>
                  <th style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {guardians.map((g: any) => (
                  <tr key={g.id} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.05)', fontSize: '0.9rem' }}>
                    <td style={{ padding: '0.85rem 1rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                      <span>{g.firstName} {g.lastName}</span>
                    </td>
                    <td style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>{g.phone || 'N/A'}</td>
                    <td style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>{g.email || 'N/A'}</td>
                    <td style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>{g.occupation || 'N/A'}</td>
                    <td style={{ padding: '0.85rem 1rem' }}>
                      <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                        {g.students?.length > 0 ? (
                          g.students.map((sg: any) => (
                            <Link key={sg.student.id} href={`/dashboard/students/${sg.student.id}?schoolId=${selectedSchoolId}`} style={{
                              fontSize: '0.75rem',
                              padding: '2px 8px',
                              borderRadius: '4px',
                              background: 'rgba(245, 158, 11, 0.15)',
                              color: '#FDE68A',
                              border: '1px solid rgba(245, 158, 11, 0.3)',
                              textDecoration: 'none'
                            }}>
                              {sg.student.firstName} ({sg.student.studentNumber})
                            </Link>
                          ))
                        ) : (
                          <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>No links</span>
                        )}
                      </div>
                    </td>
                    <td style={{ padding: '0.85rem 1rem' }}>
                      {(() => {
                        const status = getGuardianPortalStatus(g);
                        return (
                          <span style={{
                            fontSize: '0.75rem',
                            padding: '3px 8px',
                            borderRadius: '12px',
                            background: status.badgeStyle.bg,
                            color: status.badgeStyle.color,
                            border: status.badgeStyle.border,
                            fontWeight: 600,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px'
                          }}>
                            {status.icon === 'active' && <UserCheck size={12} />}
                            {status.icon === 'placeholder' && <AlertCircle size={12} />}
                            {status.icon === 'pending' && <Clock size={12} />}
                            {status.icon === 'expired' && <AlertCircle size={12} />}
                            {status.icon === 'revoked' && <X size={12} />}
                            {status.label}
                          </span>
                        );
                      })()}
                    </td>
                    <td style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>
                      <button
                        id={`view-guardian-btn-${g.id}`}
                        type="button"
                        onClick={() => openGuardianDetail(g.id)}
                        className="btn-secondary"
                        style={{
                          padding: '6px 12px',
                          fontSize: '0.8rem',
                          fontWeight: 600,
                          borderRadius: '6px',
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px'
                        }}
                      >
                        View Profile
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        )}

        {/* Server-Backed Pagination Bar (Defect 5) */}
        {((activeTab === 'students' && totalStudents > 0) || (activeTab === 'guardians' && totalGuardians > 0)) && (
          <div className="pagination-container" style={{ marginTop: '1.25rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
              <span>
                Showing {Math.min((page - 1) * pageSize + 1, activeTab === 'students' ? totalStudents : totalGuardians)} to{' '}
                {Math.min(page * pageSize, activeTab === 'students' ? totalStudents : totalGuardians)} of{' '}
                {activeTab === 'students' ? totalStudents : totalGuardians} {activeTab === 'students' ? 'students' : 'guardians'}
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span>Per page:</span>
                <select
                  id="page-size-select"
                  className="select-field"
                  value={pageSize}
                  onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}
                  style={{ padding: '0.25rem 0.5rem', fontSize: '0.8rem' }}
                >
                  <option value={10}>10</option>
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                </select>
              </div>
            </div>

            <div className="pagination-controls">
              <button
                id="pagination-prev-btn"
                className="pagination-btn"
                onClick={() => setPage(p => Math.max(1, p - 1))}
                disabled={page <= 1 || loading}
                title="Previous page"
              >
                &larr; Prev
              </button>
              <span style={{ padding: '0 0.5rem', fontWeight: 600 }}>
                Page {page} of {Math.max(1, Math.ceil((activeTab === 'students' ? totalStudents : totalGuardians) / pageSize))}
              </span>
              <button
                id="pagination-next-btn"
                className="pagination-btn"
                onClick={() => setPage(p => Math.min(Math.max(1, Math.ceil((activeTab === 'students' ? totalStudents : totalGuardians) / pageSize)), p + 1))}
                disabled={page >= Math.ceil((activeTab === 'students' ? totalStudents : totalGuardians) / pageSize) || loading}
                title="Next page"
              >
                Next &rarr;
              </button>
            </div>
          </div>
        )}
      </section>

      {/* MODAL: Register Student */}
      {isStudentModalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0, 0, 0, 0.7)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: '1rem' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '520px', padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1.25rem', maxHeight: '90vh', overflowY: 'auto' }}>
            <h2 style={{ fontSize: '1.25rem', fontWeight: 800 }}>Register New Student</h2>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Enter student personal information. Sequential student number is auto-generated concurrency-safely.
            </p>

            {/* Modal Error Alert (Defect 3) */}
            {modalError && (
              <div id="modal-error-alert" className="modal-error-banner" role="alert" aria-live="assertive">
                <AlertCircle size={18} />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleRegisterStudent} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>First Name *</label>
                  <input id="input-student-first-name" type="text" required value={firstName} onChange={e => setFirstName(e.target.value)} style={{ width: '100%', padding: '0.6rem', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Last Name *</label>
                  <input id="input-student-last-name" type="text" required value={lastName} onChange={e => setLastName(e.target.value)} style={{ width: '100%', padding: '0.6rem', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Middle Name</label>
                <input id="input-student-middle-name" type="text" value={middleName} onChange={e => setMiddleName(e.target.value)} style={{ width: '100%', padding: '0.6rem', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Gender</label>
                  <select className="select-field" value={gender} onChange={e => setGender(e.target.value)} style={{ width: '100%' }}>
                    <option value="MALE">Male</option>
                    <option value="FEMALE">Female</option>
                    <option value="OTHER">Other</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Campus Assignment</label>
                  <select className="select-field" value={formCampusId} onChange={e => setFormCampusId(e.target.value)} style={{ width: '100%' }}>
                    <option value="">Unassigned</option>
                    {campuses.map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Date of Birth</label>
                  <input id="input-student-dob" type="date" value={dateOfBirth} onChange={e => setDateOfBirth(e.target.value)} style={{ width: '100%', padding: '0.6rem', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Admission Date</label>
                  <input id="input-student-admission-date" type="date" value={admissionDate} onChange={e => setAdmissionDate(e.target.value)} style={{ width: '100%', padding: '0.6rem', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Nationality</label>
                <input type="text" value={nationality} onChange={e => setNationality(e.target.value)} style={{ width: '100%', padding: '0.6rem', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
              </div>

              {/* Step 5B Initial Academic Placement */}
              <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--teal-accent)', textTransform: 'uppercase' }}>
                  Initial Academic Placement (Optional)
                </span>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Academic Session</label>
                    <select id="input-student-academic-year" className="select-field" value={formYearId} onChange={e => setFormYearId(e.target.value)} style={{ width: '100%' }}>
                      <option value="">-- No placement now --</option>
                      {academicYears.map(y => (
                        <option key={y.id} value={y.id}>{y.name} {y.isCurrent ? '(Current)' : ''}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Class</label>
                    <select id="input-student-class" className="select-field" value={formClassId} onChange={e => { setFormClassId(e.target.value); setFormArmId(''); }} style={{ width: '100%' }}>
                      <option value="">-- No class --</option>
                      {classes.map(c => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </div>
                </div>
                {formClassId && (
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Stream (Class Arm)</label>
                    <select id="input-student-arm" className="select-field" value={formArmId} onChange={e => setFormArmId(e.target.value)} style={{ width: '100%' }}>
                      <option value="">-- Unassigned Arm --</option>
                      {classes.find(c => c.id === formClassId)?.arms?.map((a: any) => (
                        <option key={a.id} value={a.id}>{a.name} ({a.campus ? a.campus.name : 'All Campuses'})</option>
                      ))}
                    </select>
                  </div>
                )}
                {formClassId && formRequiresPathway && (
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>
                      Academic Pathway <span style={{ color: '#F87171' }}>*</span>
                    </label>
                    <select
                      id="input-student-pathway"
                      className="select-field"
                      value={formSubjectGroupId}
                      onChange={e => setFormSubjectGroupId(e.target.value)}
                      required
                      disabled={pathwayConfigLoading}
                      style={{ width: '100%' }}
                    >
                      <option value="">{pathwayConfigLoading ? 'Loading pathways...' : '-- Select Academic Pathway --'}</option>
                      {pathwayGroups.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name} ({g.code})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1rem' }}>
                <button type="button" onClick={() => { setIsStudentModalOpen(false); setModalError(null); }} className="btn-secondary" style={{ padding: '0.6rem 1.25rem' }}>Cancel</button>
                <button id="submit-student-btn" type="submit" disabled={isSubmitting} className="btn-primary" style={{ padding: '0.6rem 1.25rem' }}>
                  {isSubmitting ? 'Registering Student...' : 'Register Student'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Create Guardian */}
      {isGuardianModalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0, 0, 0, 0.7)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: '1rem' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '480px', padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <h2 style={{ fontSize: '1.25rem', fontWeight: 800 }}>Create Guardian Profile</h2>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Register parent or guardian into the organization directory.
            </p>

            {/* Modal Error Alert (Defect 3) */}
            {modalError && (
              <div id="guardian-modal-error-alert" className="modal-error-banner" role="alert" aria-live="assertive">
                <AlertCircle size={18} />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleCreateGuardian} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>First Name *</label>
                  <input id="input-guardian-first-name" type="text" required value={guardianFirstName} onChange={e => setGuardianFirstName(e.target.value)} style={{ width: '100%', padding: '0.6rem', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Last Name *</label>
                  <input id="input-guardian-last-name" type="text" required value={guardianLastName} onChange={e => setGuardianLastName(e.target.value)} style={{ width: '100%', padding: '0.6rem', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Phone Number</label>
                <input id="input-guardian-phone" type="tel" value={guardianPhone} onChange={e => setGuardianPhone(e.target.value)} placeholder="+234..." style={{ width: '100%', padding: '0.6rem', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Email Address</label>
                <input id="input-guardian-email" type="email" value={guardianEmail} onChange={e => setGuardianEmail(e.target.value)} style={{ width: '100%', padding: '0.6rem', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Residential Address</label>
                <input type="text" value={guardianAddress} onChange={e => setGuardianAddress(e.target.value)} style={{ width: '100%', padding: '0.6rem', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Occupation</label>
                <input type="text" value={guardianOccupation} onChange={e => setGuardianOccupation(e.target.value)} style={{ width: '100%', padding: '0.6rem', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }} />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1rem' }}>
                <button type="button" onClick={() => { setIsGuardianModalOpen(false); setModalError(null); }} className="btn-secondary" style={{ padding: '0.6rem 1.25rem' }}>Cancel</button>
                <button id="submit-guardian-btn" type="submit" disabled={isSubmitting} className="btn-primary" style={{ padding: '0.6rem 1.25rem' }}>
                  {isSubmitting ? 'Creating Guardian...' : 'Create Guardian'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DRAWER / MODAL: Guardian Details & Portal Account */}
      {isGuardianDrawerOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0, 0, 0, 0.75)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: '1rem' }}>
          <div id="guardian-detail-modal" className="glass-panel" style={{ width: '100%', maxWidth: '640px', padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1.25rem', maxHeight: '90vh', overflowY: 'auto' }}>
            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '1rem' }}>
              <div>
                <h2 style={{ fontSize: '1.35rem', fontWeight: 800, margin: 0, color: 'var(--text-primary)' }}>
                  Guardian Profile
                </h2>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', margin: '0.25rem 0 0' }}>
                  Identity, linked wards, portal activation status, and access management.
                </p>
              </div>
              <button
                id="close-guardian-drawer-btn"
                type="button"
                onClick={() => {
                  setIsGuardianDrawerOpen(false);
                  setSelectedGuardianDetail(null);
                  setInviteSuccessData(null);
                  setInviteError(null);
                  setIsEditingGuardianProfile(false);
                  setEditGuardianError(null);
                  setEditGuardianSuccess(null);
                }}
                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '4px' }}
                title="Close"
              >
                <X size={20} />
              </button>
            </div>

            {/* Loading */}
            {loadingGuardianDetail && (
              <div style={{ padding: '2.5rem', textAlign: 'center', color: 'var(--teal-accent)' }}>
                <p style={{ fontWeight: 600 }}>Loading guardian record...</p>
              </div>
            )}

            {/* Error */}
            {guardianDrawerError && (
              <div style={{ background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)', borderRadius: '8px', padding: '0.85rem', color: '#FCA5A5', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <AlertCircle size={18} />
                <span>{guardianDrawerError}</span>
              </div>
            )}

            {/* Details Content */}
            {!loadingGuardianDetail && selectedGuardianDetail && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                {/* 1. Identity & Contact */}
                <div style={{ background: 'rgba(255, 255, 255, 0.03)', border: '1px solid var(--border-subtle)', borderRadius: '10px', padding: '1rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--teal-accent)', fontWeight: 700, fontSize: '0.85rem', textTransform: 'uppercase' }}>
                      <Users size={16} />
                      <span>Guardian Identity & Contact</span>
                    </div>
                    {!isEditingGuardianProfile && (
                      <button
                        id="edit-guardian-profile-btn"
                        type="button"
                        onClick={() => startEditingGuardian(selectedGuardianDetail)}
                        style={{
                          background: 'rgba(20, 184, 166, 0.12)',
                          border: '1px solid rgba(20, 184, 166, 0.3)',
                          color: 'var(--teal-accent)',
                          borderRadius: '6px',
                          padding: '0.35rem 0.75rem',
                          fontSize: '0.8rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          transition: 'all 0.15s ease'
                        }}
                      >
                        <Edit3 size={14} />
                        <span>Edit Profile</span>
                      </button>
                    )}
                  </div>

                  {/* Feedback Messages */}
                  {editGuardianSuccess && (
                    <div style={{ background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.3)', borderRadius: '6px', padding: '0.65rem 0.85rem', color: '#6EE7B7', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.85rem' }}>
                      <CheckCircle2 size={16} />
                      <span>{editGuardianSuccess}</span>
                    </div>
                  )}
                  {editGuardianError && (
                    <div style={{ background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)', borderRadius: '6px', padding: '0.65rem 0.85rem', color: '#FCA5A5', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.85rem' }}>
                      <AlertCircle size={16} />
                      <span>{editGuardianError}</span>
                    </div>
                  )}

                  {isEditingGuardianProfile ? (
                    <form onSubmit={handleSaveGuardianProfile} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                        <div>
                          <label style={{ display: 'block', color: 'var(--text-muted)', fontSize: '0.75rem', marginBottom: '0.25rem' }}>
                            First Name <span style={{ color: '#EF4444' }}>*</span>
                          </label>
                          <input
                            id="edit-guardian-first-name"
                            type="text"
                            required
                            value={editFirstName}
                            onChange={(e) => setEditFirstName(e.target.value)}
                            style={{
                              width: '100%',
                              background: 'rgba(255, 255, 255, 0.05)',
                              border: '1px solid var(--border-subtle)',
                              borderRadius: '6px',
                              padding: '0.45rem 0.65rem',
                              color: 'var(--text-primary)',
                              fontSize: '0.875rem',
                              outline: 'none'
                            }}
                          />
                        </div>
                        <div>
                          <label style={{ display: 'block', color: 'var(--text-muted)', fontSize: '0.75rem', marginBottom: '0.25rem' }}>
                            Last Name <span style={{ color: '#EF4444' }}>*</span>
                          </label>
                          <input
                            id="edit-guardian-last-name"
                            type="text"
                            required
                            value={editLastName}
                            onChange={(e) => setEditLastName(e.target.value)}
                            style={{
                              width: '100%',
                              background: 'rgba(255, 255, 255, 0.05)',
                              border: '1px solid var(--border-subtle)',
                              borderRadius: '6px',
                              padding: '0.45rem 0.65rem',
                              color: 'var(--text-primary)',
                              fontSize: '0.875rem',
                              outline: 'none'
                            }}
                          />
                        </div>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                        <div>
                          <label style={{ display: 'block', color: 'var(--text-muted)', fontSize: '0.75rem', marginBottom: '0.25rem' }}>
                            Contact Email Address
                          </label>
                          <input
                            id="edit-guardian-email"
                            type="email"
                            value={editEmail}
                            onChange={(e) => setEditEmail(e.target.value)}
                            style={{
                              width: '100%',
                              background: 'rgba(255, 255, 255, 0.05)',
                              border: '1px solid var(--border-subtle)',
                              borderRadius: '6px',
                              padding: '0.45rem 0.65rem',
                              color: 'var(--text-primary)',
                              fontSize: '0.875rem',
                              outline: 'none'
                            }}
                          />
                        </div>
                        <div>
                          <label style={{ display: 'block', color: 'var(--text-muted)', fontSize: '0.75rem', marginBottom: '0.25rem' }}>
                            Phone Number
                          </label>
                          <input
                            id="edit-guardian-phone"
                            type="tel"
                            value={editPhone}
                            onChange={(e) => setEditPhone(e.target.value)}
                            style={{
                              width: '100%',
                              background: 'rgba(255, 255, 255, 0.05)',
                              border: '1px solid var(--border-subtle)',
                              borderRadius: '6px',
                              padding: '0.45rem 0.65rem',
                              color: 'var(--text-primary)',
                              fontSize: '0.875rem',
                              outline: 'none'
                            }}
                          />
                        </div>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                        <div>
                          <label style={{ display: 'block', color: 'var(--text-muted)', fontSize: '0.75rem', marginBottom: '0.25rem' }}>
                            Occupation
                          </label>
                          <input
                            id="edit-guardian-occupation"
                            type="text"
                            value={editOccupation}
                            onChange={(e) => setEditOccupation(e.target.value)}
                            style={{
                              width: '100%',
                              background: 'rgba(255, 255, 255, 0.05)',
                              border: '1px solid var(--border-subtle)',
                              borderRadius: '6px',
                              padding: '0.45rem 0.65rem',
                              color: 'var(--text-primary)',
                              fontSize: '0.875rem',
                              outline: 'none'
                            }}
                          />
                        </div>
                        <div>
                          <label style={{ display: 'block', color: 'var(--text-muted)', fontSize: '0.75rem', marginBottom: '0.25rem' }}>
                            Residential Address
                          </label>
                          <input
                            id="edit-guardian-address"
                            type="text"
                            value={editAddress}
                            onChange={(e) => setEditAddress(e.target.value)}
                            style={{
                              width: '100%',
                              background: 'rgba(255, 255, 255, 0.05)',
                              border: '1px solid var(--border-subtle)',
                              borderRadius: '6px',
                              padding: '0.45rem 0.65rem',
                              color: 'var(--text-primary)',
                              fontSize: '0.875rem',
                              outline: 'none'
                            }}
                          />
                        </div>
                      </div>

                      {/* Security notice if guardian has an active linked account */}
                      {selectedGuardianDetail.user && selectedGuardianDetail.user.isActive && (
                        <div style={{ background: 'rgba(59, 130, 246, 0.08)', border: '1px solid rgba(59, 130, 246, 0.25)', borderRadius: '6px', padding: '0.75rem', fontSize: '0.8rem', color: '#93C5FD' }}>
                          <p style={{ margin: '0 0 0.35rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                            <Shield size={14} />
                            <span>Confirmed Portal Login Identity: <strong>{selectedGuardianDetail.user.email}</strong></span>
                          </p>
                          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
                            Modifying the contact email above updates administrative school records and guardian communications. To protect account security, updating the confirmed portal login identity requires an independent ownership verification process and is not changed automatically.
                          </p>
                        </div>
                      )}

                      {/* Form Actions */}
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.5rem' }}>
                        <button
                          id="cancel-guardian-profile-btn"
                          type="button"
                          onClick={cancelEditingGuardian}
                          disabled={isSavingGuardianProfile}
                          style={{
                            background: 'rgba(255, 255, 255, 0.05)',
                            border: '1px solid var(--border-subtle)',
                            color: 'var(--text-secondary)',
                            borderRadius: '6px',
                            padding: '0.45rem 0.85rem',
                            fontSize: '0.85rem',
                            fontWeight: 600,
                            cursor: 'pointer'
                          }}
                        >
                          Cancel
                        </button>
                        <button
                          id="save-guardian-profile-btn"
                          type="submit"
                          disabled={isSavingGuardianProfile}
                          style={{
                            background: 'var(--teal-accent)',
                            border: 'none',
                            color: '#042F2E',
                            borderRadius: '6px',
                            padding: '0.45rem 1rem',
                            fontSize: '0.85rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.35rem'
                          }}
                        >
                          <Save size={15} />
                          <span>{isSavingGuardianProfile ? 'Saving...' : 'Save Changes'}</span>
                        </button>
                      </div>
                    </form>
                  ) : (
                    <>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', fontSize: '0.875rem' }}>
                        <div>
                          <span style={{ display: 'block', color: 'var(--text-muted)', fontSize: '0.75rem' }}>Full Name</span>
                          <strong style={{ color: 'var(--text-primary)' }}>{selectedGuardianDetail.firstName} {selectedGuardianDetail.lastName}</strong>
                        </div>
                        <div>
                          <span style={{ display: 'block', color: 'var(--text-muted)', fontSize: '0.75rem' }}>Contact Email</span>
                          <strong style={{ color: 'var(--text-primary)' }}>{selectedGuardianDetail.email || 'N/A'}</strong>
                        </div>
                        <div>
                          <span style={{ display: 'block', color: 'var(--text-muted)', fontSize: '0.75rem' }}>Phone Number</span>
                          <span style={{ color: 'var(--text-secondary)' }}>{selectedGuardianDetail.phone || 'N/A'}</span>
                        </div>
                        <div>
                          <span style={{ display: 'block', color: 'var(--text-muted)', fontSize: '0.75rem' }}>Occupation</span>
                          <span style={{ color: 'var(--text-secondary)' }}>{selectedGuardianDetail.occupation || 'N/A'}</span>
                        </div>
                      </div>
                      {selectedGuardianDetail.address && (
                        <div style={{ marginTop: '0.5rem', fontSize: '0.85rem' }}>
                          <span style={{ display: 'block', color: 'var(--text-muted)', fontSize: '0.75rem' }}>Residential Address</span>
                          <span style={{ color: 'var(--text-secondary)' }}>{selectedGuardianDetail.address}</span>
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* 2. Portal Access & Activation Status */}
                <div style={{ background: 'rgba(255, 255, 255, 0.03)', border: '1px solid var(--border-subtle)', borderRadius: '10px', padding: '1rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--teal-accent)', fontWeight: 700, fontSize: '0.85rem', textTransform: 'uppercase' }}>
                      <KeyRound size={16} />
                      <span>Portal Account & Security</span>
                    </div>
                    {/* Status Badge */}
                    {(() => {
                      const status = getGuardianPortalStatus(selectedGuardianDetail);
                      return (
                        <span id="guardian-portal-status-badge" style={{
                          fontSize: '0.75rem',
                          padding: '2px 8px',
                          borderRadius: '12px',
                          background: status.badgeStyle.bg,
                          color: status.badgeStyle.color,
                          border: status.badgeStyle.border,
                          fontWeight: 600,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px'
                        }}>
                          {status.icon === 'active' && <UserCheck size={12} />}
                          {status.icon === 'placeholder' && <AlertCircle size={12} />}
                          {status.icon === 'pending' && <Clock size={12} />}
                          {status.icon === 'expired' && <AlertCircle size={12} />}
                          {status.icon === 'revoked' && <X size={12} />}
                          {status.label}
                        </span>
                      );
                    })()}
                  </div>

                  <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    {selectedGuardianDetail.user && selectedGuardianDetail.user.isActive ? (
                      <div>
                        <p style={{ margin: 0 }}>This guardian has a confirmed login identity associated with <strong>{selectedGuardianDetail.user.email}</strong>.</p>
                        {selectedGuardianDetail.email && selectedGuardianDetail.user.email && selectedGuardianDetail.email.toLowerCase() !== selectedGuardianDetail.user.email.toLowerCase() && (
                          <div style={{ marginTop: '0.4rem', fontSize: '0.75rem', color: '#FCD34D', background: 'rgba(245, 158, 11, 0.08)', padding: '4px 8px', borderRadius: '4px', border: '1px solid rgba(245, 158, 11, 0.2)' }}>
                            Note: Contact email ({selectedGuardianDetail.email}) differs from confirmed login email ({selectedGuardianDetail.user.email}). Confirmed portal login identity remains active.
                          </div>
                        )}
                        {selectedGuardianDetail.user.lastLoginAt && (
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'block', marginTop: '0.25rem' }}>
                            Last login: {new Date(selectedGuardianDetail.user.lastLoginAt).toLocaleString()}
                          </span>
                        )}
                      </div>
                    ) : selectedGuardianDetail.user && !selectedGuardianDetail.user.isActive ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                        <p style={{ margin: 0 }}>
                          This profile is linked to an unactivated synthetic placeholder identity (<strong>{selectedGuardianDetail.user.email}</strong>).
                          Because this account is inactive, login is disabled and new activation invitations cannot be dispatched until it is detached.
                        </p>
                        <p style={{ margin: 0, fontSize: '0.8rem', color: '#9CA3AF' }}>
                          Unlinking this placeholder will remove the dormant user reference and allow you to issue a fresh, secure portal activation invitation. All 4 linked ward relationships, student records, and class placements remain 100% preserved.
                        </p>

                        {/* Unlink Action */}
                        {!isUnlinkConfirmOpen ? (
                          <div style={{ marginTop: '0.5rem' }}>
                            <button
                              id="unlink-guardian-placeholder-btn"
                              type="button"
                              onClick={() => { setIsUnlinkConfirmOpen(true); setUnlinkErrorMsg(null); }}
                              className="btn-secondary"
                              style={{
                                padding: '0.5rem 1rem',
                                fontSize: '0.85rem',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.5rem',
                                borderRadius: '6px',
                                border: '1px solid rgba(239, 68, 68, 0.4)',
                                color: '#FCA5A5',
                                cursor: 'pointer'
                              }}
                            >
                              <UserMinus size={15} />
                              <span>Unlink Inactive Placeholder</span>
                            </button>
                          </div>
                        ) : (
                          <div id="unlink-confirmation-card" style={{ background: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.3)', borderRadius: '8px', padding: '1rem', marginTop: '0.5rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#F87171', fontWeight: 700, fontSize: '0.85rem' }}>
                              <AlertCircle size={16} />
                              <span>Confirm Unlink Inactive Placeholder</span>
                            </div>
                            <p style={{ margin: 0, fontSize: '0.825rem', color: '#E5E7EB', lineHeight: '1.4' }}>
                              Are you sure you want to unlink inactive user account <strong>{selectedGuardianDetail.user.email}</strong>?
                              This action removes the dormant user reference so a fresh activation invitation can be issued.
                              <strong> All linked student relationships, class placements, and attendance records will remain completely intact.</strong>
                            </p>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                              <button
                                id="cancel-unlink-guardian-btn"
                                type="button"
                                onClick={() => { setIsUnlinkConfirmOpen(false); setUnlinkErrorMsg(null); }}
                                className="btn-secondary"
                                style={{ padding: '0.4rem 0.85rem', fontSize: '0.8rem', borderRadius: '6px' }}
                              >
                                Cancel
                              </button>
                              <button
                                id="confirm-unlink-guardian-btn"
                                type="button"
                                disabled={isUnlinking}
                                onClick={() => handleUnlinkInactivePlaceholder(selectedGuardianDetail.id)}
                                style={{
                                  padding: '0.4rem 0.85rem',
                                  fontSize: '0.8rem',
                                  borderRadius: '6px',
                                  background: '#DC2626',
                                  color: '#FFFFFF',
                                  border: 'none',
                                  fontWeight: 600,
                                  cursor: isUnlinking ? 'not-allowed' : 'pointer',
                                  opacity: isUnlinking ? 0.7 : 1,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '0.4rem'
                                }}
                              >
                                {isUnlinking ? 'Unlinking Placeholder...' : 'Confirm & Unlink Placeholder'}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div>
                        <p style={{ margin: 0 }}>
                          {selectedGuardianDetail.latestInvitation
                            ? `Invitation sent to ${selectedGuardianDetail.latestInvitation.recipientEmail}. Expires: ${new Date(selectedGuardianDetail.latestInvitation.expiresAt).toLocaleDateString()}.`
                            : 'This guardian has not yet been invited to the SchoolOS Guardian Portal.'}
                        </p>
                      </div>
                    )}

                    {/* Unlink Feedback */}
                    {unlinkSuccessMsg && (
                      <div id="unlink-success-banner" style={{ marginTop: '0.5rem', background: 'rgba(16, 185, 129, 0.1)', border: '1px solid rgba(16, 185, 129, 0.3)', borderRadius: '8px', padding: '0.75rem', color: '#34D399', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <CheckCircle2 size={16} />
                        <span>{unlinkSuccessMsg}</span>
                      </div>
                    )}
                    {unlinkErrorMsg && (
                      <div id="unlink-error-banner" style={{ marginTop: '0.5rem', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)', borderRadius: '8px', padding: '0.75rem', color: '#FCA5A5', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <AlertCircle size={16} />
                        <span>{unlinkErrorMsg}</span>
                      </div>
                    )}

                    {/* Action button: Issue Portal Invitation (Available when unlinked) */}
                    {!selectedGuardianDetail.user && (
                      <div style={{ marginTop: '0.75rem' }}>
                        <button
                          id="issue-guardian-invite-btn"
                          type="button"
                          disabled={isIssuingInvite || !selectedGuardianDetail.email}
                          onClick={() => handleIssuePortalInvitation(selectedGuardianDetail.id)}
                          className="btn-primary"
                          style={{
                            padding: '0.5rem 1rem',
                            fontSize: '0.85rem',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.5rem',
                            borderRadius: '6px'
                          }}
                        >
                          <Mail size={15} />
                          <span>
                            {isIssuingInvite
                              ? 'Generating Invitation...'
                              : selectedGuardianDetail.latestInvitation
                                ? 'Resend Portal Invitation'
                                : 'Issue Portal Invitation'}
                          </span>
                        </button>
                        {!selectedGuardianDetail.email && (
                          <span style={{ display: 'block', fontSize: '0.75rem', color: '#F87171', marginTop: '0.35rem' }}>
                            Guardian must have a valid email address to receive portal invitation.
                          </span>
                        )}
                      </div>
                    )}

                    {/* Invitation Success Banner */}
                    {inviteSuccessData && (
                      <div id="guardian-invite-success-card" style={{ marginTop: '0.75rem', background: 'rgba(16, 185, 129, 0.12)', border: '1px solid rgba(16, 185, 129, 0.4)', borderRadius: '8px', padding: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#34D399', fontWeight: 600, fontSize: '0.85rem' }}>
                            <CheckCircle2 size={16} />
                            <span>Invitation Generated Successfully</span>
                          </div>
                          <button
                            id="close-invite-success-btn"
                            type="button"
                            onClick={() => setInviteSuccessData(null)}
                            style={{ background: 'none', border: 'none', color: '#94A3B8', cursor: 'pointer', padding: '2px', display: 'flex', alignItems: 'center' }}
                            title="Dismiss notification"
                          >
                            <X size={15} />
                          </button>
                        </div>
                        <p style={{ margin: 0, fontSize: '0.8rem', color: '#D1D5DB' }}>
                          Secure activation link generated for <strong>{inviteSuccessData.recipientEmail}</strong>:
                        </p>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', background: 'rgba(0, 0, 0, 0.35)', padding: '0.5rem 0.65rem', borderRadius: '4px', wordBreak: 'break-all', fontSize: '0.75rem' }}>
                          <span id="guardian-activation-link-text" style={{ flex: 1, fontFamily: 'monospace', color: '#6EE7B7', userSelect: 'all' }}>
                            {typeof window !== 'undefined' ? `${window.location.origin}/activate/guardian#token=${inviteSuccessData.invitationToken}` : ''}
                          </span>
                          <button
                            id="copy-invite-link-btn"
                            type="button"
                            onClick={() => {
                              if (typeof window !== 'undefined') {
                                navigator.clipboard.writeText(`${window.location.origin}/activate/guardian#token=${inviteSuccessData.invitationToken}`);
                                setCopiedLink(true);
                                setTimeout(() => setCopiedLink(false), 3000);
                              }
                            }}
                            style={{ background: 'rgba(52, 211, 153, 0.2)', border: '1px solid rgba(52, 211, 153, 0.4)', color: '#34D399', cursor: 'pointer', padding: '4px 8px', borderRadius: '4px', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 600, flexShrink: 0 }}
                            title="Copy activation link"
                          >
                            <Copy size={13} />
                            <span>{copiedLink ? 'Copied!' : 'Copy'}</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Invitation Error Banner */}
                    {inviteError && (
                      <div style={{ marginTop: '0.75rem', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)', borderRadius: '8px', padding: '0.75rem', color: '#FCA5A5', fontSize: '0.85rem' }}>
                        {inviteError}
                      </div>
                    )}
                  </div>
                </div>

                {/* 3. Linked Children (Wards) */}
                <div style={{ background: 'rgba(255, 255, 255, 0.03)', border: '1px solid var(--border-subtle)', borderRadius: '10px', padding: '1rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem', color: 'var(--teal-accent)', fontWeight: 700, fontSize: '0.85rem', textTransform: 'uppercase' }}>
                    <GraduationCap size={16} />
                    <span>Linked Wards ({selectedGuardianDetail.students?.length || 0})</span>
                  </div>

                  {selectedGuardianDetail.students?.length === 0 ? (
                    <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', margin: 0 }}>
                      No students are currently linked to this guardian record.
                    </p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                      {selectedGuardianDetail.students.map((sg: any) => {
                        const enrollment = sg.student?.enrollments?.[0];
                        return (
                          <div
                            key={sg.student.id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              padding: '0.65rem 0.85rem',
                              background: 'rgba(255, 255, 255, 0.02)',
                              border: '1px solid rgba(255, 255, 255, 0.06)',
                              borderRadius: '8px'
                            }}
                          >
                            <div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                <strong style={{ color: 'var(--text-primary)', fontSize: '0.9rem' }}>
                                  {sg.student.firstName} {sg.student.lastName}
                                </strong>
                                <span style={{ fontSize: '0.75rem', padding: '1px 6px', borderRadius: '4px', background: 'rgba(245, 158, 11, 0.15)', color: '#FDE68A', border: '1px solid rgba(245, 158, 11, 0.3)' }}>
                                  {sg.student.studentNumber}
                                </span>
                                <span style={{ fontSize: '0.7rem', padding: '1px 6px', borderRadius: '4px', background: 'rgba(56, 189, 248, 0.15)', color: '#38BDF8' }}>
                                  {sg.relationship || 'GUARDIAN'}
                                </span>
                                {sg.isPrimary && (
                                  <span style={{ fontSize: '0.7rem', padding: '1px 6px', borderRadius: '4px', background: 'rgba(16, 185, 129, 0.15)', color: '#34D399' }}>
                                    Primary Contact
                                  </span>
                                )}
                              </div>
                              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                                Class: {enrollment?.class?.name || 'Unassigned'} {enrollment?.classArm ? `— ${enrollment.classArm.name}` : ''}
                                {enrollment?.campus ? ` (${enrollment.campus.name})` : ''}
                              </div>
                            </div>

                            <Link
                              href={`/dashboard/students/${sg.student.id}?schoolId=${selectedSchoolId}`}
                              style={{
                                fontSize: '0.75rem',
                                color: 'var(--teal-accent)',
                                textDecoration: 'none',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '3px'
                              }}
                            >
                              <span>View Student</span>
                              <ChevronRight size={13} />
                            </Link>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  );
}


export default function StudentsDirectoryPage() {
  return (
    <Suspense fallback={<div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>Loading student directory...</div>}>
      <StudentsDirectoryContent />
    </Suspense>
  );
}
