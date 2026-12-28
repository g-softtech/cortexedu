'use client';

import React, { useState, useEffect, useCallback, Suspense, useMemo } from 'react';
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
  Calendar,
  Layers,
  GraduationCap,
  AlertTriangle,
  RotateCcw,
  PowerOff,
  Edit2,
  X,
  RefreshCw,
  School,
  Sparkles,
  Info,
  Clock,
  Tag,
  Check,
  Eye,
  Archive,
  BarChart3,
  GitCompare,
  List,
  LayoutGrid,
  ShieldCheck,
  Users
} from 'lucide-react';

// =========================================================================
// TYPES & DATA CONTRACTS
// =========================================================================

interface AcademicYearItem {
  id: string;
  name: string;
  code: string;
  isCurrent: boolean;
  status: string;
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

interface SubjectGroupItem {
  id: string;
  tenantId: string;
  schoolId: string;
  name: string;
  normalizedName: string;
  code: string;
  normalizedCode: string;
  description?: string | null;
  status: 'ACTIVE' | 'ARCHIVED';
  createdAt: string;
  updatedAt: string;
  _count?: {
    offerings?: number;
  };
}

interface ClassSubjectOfferingItem {
  id: string;
  tenantId: string;
  schoolId: string;
  academicYearId: string;
  classId: string;
  classArmId?: string | null;
  subjectId: string;
  subjectGroupId?: string | null;
  offeringType: 'COMPULSORY' | 'ELECTIVE' | 'REMEDIAL';
  periodsPerWeek: number;
  status: 'ACTIVE' | 'INACTIVE';
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
  academicYear?: AcademicYearItem;
  class?: ClassItem;
  classArm?: ClassArmItem | null;
  subject?: SubjectItem;
  subjectGroup?: SubjectGroupItem | null;
}

interface WorkloadSummary {
  totalCompulsoryPeriods: number;
  exceedsGuideline: boolean;
  guidelineThreshold: number;
  advisoryNotice: string | null;
}

interface ReconciliationFinding {
  id: string;
  offeringId?: string;
  assignmentId?: string;
  academicYearId: string;
  academicYearName: string;
  classId: string;
  className: string;
  classArmId?: string | null;
  armName: string;
  subjectId: string;
  subjectName: string;
  subjectCode: string;
  periodsPerWeek?: number | null;
  offeringType?: string | null;
  assignedTeachers: Array<{
    id: string;
    staffProfileId: string;
    teacherName: string;
    role: string;
  }>;
  findings: {
    curriculum: string;
    staffing: string;
    structure: string;
    coTeaching: string | null;
  };
}

interface ReconciliationMetrics {
  totalOfferings: number;
  totalAssignments: number;
  matchedCount: number;
  unassignedOfferingsCount: number;
  unconfiguredAssignmentsCount: number;
  staffMismatchCount: number;
  coTeachingCount: number;
}

// =========================================================================
// MAIN COMPONENT
// =========================================================================

function ClassCurriculumContent() {
  const { user, activeWorkspace, workspaces, isLoading, isAuthenticated } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  const roles = user?.roles || [];
  const isAdmin = user?.platformRole === 'SUPER_ADMIN' || roles.includes('TENANT_ADMIN') || roles.includes('SCHOOL_ADMIN');
  const isTeacher = roles.includes('TEACHER');
  const isTeacherOnly = isTeacher && !isAdmin;

  // Tab mode: 'offerings' | 'reconciliation' | 'groups'
  const [activeTab, setActiveTab] = useState<'offerings' | 'reconciliation' | 'groups'>('offerings');

  useEffect(() => {
    if (isTeacherOnly && activeTab !== 'offerings') {
      setActiveTab('offerings');
    }
  }, [isTeacherOnly, activeTab]);

  // School Selection
  const availableSchools = useMemo(() => {
    const list: Array<{ id: string; name: string; code: string; tenantId: string }> = [];
    for (const ws of workspaces) {
      if (ws.type === 'TENANT') {
        const tw = ws as TenantWorkspace;
        for (const s of tw.schools) {
          if (!list.some((item) => item.id === s.schoolId)) {
            list.push({
              id: s.schoolId,
              name: s.schoolName,
              code: s.schoolCode,
              tenantId: tw.tenantId,
            });
          }
        }
      }
    }
    return list;
  }, [workspaces]);

  const [selectedSchoolId, setSelectedSchoolId] = useState<string>('');

  // Auxiliary Metadata
  const [academicYears, setAcademicYears] = useState<AcademicYearItem[]>([]);
  const [selectedYearId, setSelectedYearId] = useState<string>('');
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [subjectGroups, setSubjectGroups] = useState<SubjectGroupItem[]>([]);
  const [pathwayConfigClassId, setPathwayConfigClassId] = useState<string>('');
  const [requiresPathway, setRequiresPathway] = useState<boolean>(false);
  const [pathwayConfigLoading, setPathwayConfigLoading] = useState<boolean>(false);
  const [pathwayConfigSaving, setPathwayConfigSaving] = useState<boolean>(false);
  const [pathwayConfigMsg, setPathwayConfigMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!pathwayConfigClassId && classes.length > 0) {
      setPathwayConfigClassId(classes[0].id);
    }
  }, [classes, pathwayConfigClassId]);

  useEffect(() => {
    if (!selectedSchoolId || !selectedYearId || !pathwayConfigClassId) return;
    let cancelled = false;
    setPathwayConfigLoading(true);
    setPathwayConfigMsg(null);
    apiFetch<{ requiresPathway?: boolean }>(
      `api/v1/students/pathways/class-config?schoolId=${encodeURIComponent(selectedSchoolId)}&academicYearId=${encodeURIComponent(selectedYearId)}&classId=${encodeURIComponent(pathwayConfigClassId)}`
    )
      .then((res) => {
        if (!cancelled && res.success && res.data) {
          setRequiresPathway(Boolean(res.data.requiresPathway));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setPathwayConfigLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedSchoolId, selectedYearId, pathwayConfigClassId]);

  const handleToggleClassPathway = async (nextValue: boolean) => {
    if (!selectedSchoolId || !selectedYearId || !pathwayConfigClassId) return;
    const activeGroups = subjectGroups.filter((g) => g.status === 'ACTIVE');
    if (nextValue && activeGroups.length === 0) {
      setPathwayConfigMsg({ type: 'error', text: 'Create at least one active Subject Group (Pathway) before requiring pathways.' });
      return;
    }
    setPathwayConfigSaving(true);
    setPathwayConfigMsg(null);
    try {
      const res = await apiFetch<{ requiresPathway: boolean }>('api/v1/students/pathways/class-config', {
        method: 'PUT',
        body: JSON.stringify({
          schoolId: selectedSchoolId,
          academicYearId: selectedYearId,
          classId: pathwayConfigClassId,
          requiresPathway: nextValue,
        }),
      });
      if (!res.success) {
        setPathwayConfigMsg({ type: 'error', text: res.message || 'Failed to update pathway configuration.' });
        return;
      }
      setRequiresPathway(Boolean(res.data?.requiresPathway));
      setPathwayConfigMsg({
        type: 'success',
        text: `Pathway requirement ${nextValue ? 'enabled' : 'disabled'} for the selected session and class.`,
      });
    } catch (err: any) {
      setPathwayConfigMsg({ type: 'error', text: err?.message || 'Failed to update pathway configuration.' });
    } finally {
      setPathwayConfigSaving(false);
    }
  };

  // Offerings State
  const [offerings, setOfferings] = useState<ClassSubjectOfferingItem[]>([]);
  const [workloadSummary, setWorkloadSummary] = useState<WorkloadSummary | null>(null);
  const [totalOfferings, setTotalOfferings] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(20);
  const [totalPages, setTotalPages] = useState(1);

  // Campuses & Campus Filter
  const [campuses, setCampuses] = useState<Array<{ id: string; name: string; code: string }>>([]);
  const [selectedCampusId, setSelectedCampusId] = useState<string>('ALL');

  // Sync workspace campus on load or workspace switch
  useEffect(() => {
    if (activeWorkspace?.campusId) {
      setSelectedCampusId(activeWorkspace.campusId);
    } else {
      setSelectedCampusId('ALL');
    }
  }, [activeWorkspace?.campusId]);

  // Filters
  const [selectedStatus, setSelectedStatus] = useState<string>('ACTIVE');
  const [selectedTypeFilter, setSelectedTypeFilter] = useState<string>('ALL');
  const [selectedClassFilter, setSelectedClassFilter] = useState<string>('ALL');
  const [selectedArmFilter, setSelectedArmFilter] = useState<string>('ALL');
  const [selectedGroupFilter, setSelectedGroupFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');

  // Reconciliation State
  const [reconciliationMetrics, setReconciliationMetrics] = useState<ReconciliationMetrics | null>(null);
  const [reconciliationItems, setReconciliationItems] = useState<ReconciliationFinding[]>([]);
  const [reconciliationTotal, setReconciliationTotal] = useState(0);
  const [reconciliationFindingType, setReconciliationFindingType] = useState<string>('ALL');
  const [reconciliationClassFilter, setReconciliationClassFilter] = useState<string>('ALL');
  const [recPage, setRecPage] = useState(1);
  const [recTotalPages, setRecTotalPages] = useState(1);
  const [recLoading, setRecLoading] = useState(false);

  // General Loading & Feedback State
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Modals State
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [isGroupModalOpen, setIsGroupModalOpen] = useState(false);
  const [isConfirmArchiveOpen, setIsConfirmArchiveOpen] = useState(false);

  // Selected Items for Actions
  const [selectedOffering, setSelectedOffering] = useState<ClassSubjectOfferingItem | null>(null);
  const [selectedGroup, setSelectedGroup] = useState<SubjectGroupItem | null>(null);

  // Create Offering Form State
  const [formAcademicYearId, setFormAcademicYearId] = useState('');
  const [formClassId, setFormClassId] = useState('');
  const [formScope, setFormScope] = useState<'CLASS_WIDE' | 'ARM'>('CLASS_WIDE');
  const [formClassArmId, setFormClassArmId] = useState('');
  const [formSubjectId, setFormSubjectId] = useState('');
  const [formSubjectGroupId, setFormSubjectGroupId] = useState('');
  const [formOfferingType, setFormOfferingType] = useState<'COMPULSORY' | 'ELECTIVE' | 'REMEDIAL'>('COMPULSORY');
  const [formPeriodsPerWeek, setFormPeriodsPerWeek] = useState<string>('4');
  const [formNotes, setFormNotes] = useState('');
  const [formSubmitting, setFormSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Subject Group Form State
  const [groupName, setGroupName] = useState('');
  const [groupCode, setGroupCode] = useState('');
  const [groupDescription, setGroupDescription] = useState('');
  const [groupSubmitting, setGroupSubmitting] = useState(false);
  const [groupError, setGroupError] = useState<string | null>(null);

  // Campus Restriction Check
  const isCampusRestricted = activeWorkspace?.campusId !== null && activeWorkspace?.campusId !== undefined;
  const authorizedCampusId = activeWorkspace?.campusId || null;

  // Initialize selected school
  useEffect(() => {
    const qSchool = searchParams.get('schoolId');
    if (qSchool && availableSchools.some((s) => s.id === qSchool)) {
      setSelectedSchoolId(qSchool);
    } else if (activeWorkspace?.schoolId && availableSchools.some((s) => s.id === activeWorkspace.schoolId)) {
      setSelectedSchoolId(activeWorkspace.schoolId);
    } else if (availableSchools.length > 0) {
      setSelectedSchoolId(availableSchools[0].id);
    }
  }, [availableSchools, activeWorkspace, searchParams]);

  // Load Metadata (Years, Classes, Subjects, SubjectGroups)
  useEffect(() => {
    if (!selectedSchoolId) return;

    let mounted = true;
    async function loadMetadata() {
      try {
        const [yearsRes, classesRes, subjectsRes, groupsRes, campusesRes] = await Promise.all([
          apiFetch(`/api/v1/academics/years?schoolId=${selectedSchoolId}`),
          apiFetch(`/api/v1/academics/classes?schoolId=${selectedSchoolId}&status=ACTIVE`),
          apiFetch(`/api/v1/subjects?schoolId=${selectedSchoolId}&status=ACTIVE&limit=100`),
          apiFetch(`/api/v1/academics/subject-groups?schoolId=${selectedSchoolId}`),
          apiFetch(`/api/v1/academics/campuses?schoolId=${selectedSchoolId}`),
        ]);

        if (!mounted) return;

        if (campusesRes.success && Array.isArray(campusesRes.data)) {
          setCampuses(campusesRes.data);
        }

        if (yearsRes.success && Array.isArray(yearsRes.data)) {
          setAcademicYears(yearsRes.data);
          const current = yearsRes.data.find((y: any) => y.isCurrent);
          if (current) {
            setSelectedYearId(current.id);
            setFormAcademicYearId(current.id);
          } else if (yearsRes.data.length > 0) {
            setSelectedYearId(yearsRes.data[0].id);
            setFormAcademicYearId(yearsRes.data[0].id);
          }
        }

        if (classesRes.success && Array.isArray(classesRes.data)) {
          setClasses(classesRes.data);
          if (classesRes.data.length > 0) {
            setFormClassId(classesRes.data[0].id);
          }
        }

        if (subjectsRes.success && subjectsRes.data?.items) {
          setSubjects(subjectsRes.data.items);
          if (subjectsRes.data.items.length > 0) {
            setFormSubjectId(subjectsRes.data.items[0].id);
          }
        }

        if (groupsRes.success && Array.isArray(groupsRes.data)) {
          setSubjectGroups(groupsRes.data);
        }
      } catch (err: any) {
        console.error('Failed to load curriculum metadata:', err);
      }
    }

    loadMetadata();
    return () => {
      mounted = false;
    };
  }, [selectedSchoolId]);

  // Fetch Offerings
  const fetchOfferings = useCallback(async () => {
    if (!selectedSchoolId) return;

    setLoading(true);
    setError(null);
    try {
      const q = new URLSearchParams({
        schoolId: selectedSchoolId,
        page: page.toString(),
        limit: pageSize.toString(),
      });

      if (selectedYearId) q.append('academicYearId', selectedYearId);
      if (selectedStatus && selectedStatus !== 'ALL') q.append('status', selectedStatus);
      if (selectedTypeFilter && selectedTypeFilter !== 'ALL') q.append('offeringType', selectedTypeFilter);
      if (selectedClassFilter && selectedClassFilter !== 'ALL') q.append('classId', selectedClassFilter);
      if (selectedArmFilter && selectedArmFilter !== 'ALL') {
        if (selectedArmFilter === 'CLASS_WIDE') {
          q.append('classArmId', 'class-wide');
        } else {
          q.append('classArmId', selectedArmFilter);
        }
      }
      if (selectedGroupFilter && selectedGroupFilter !== 'ALL') q.append('subjectGroupId', selectedGroupFilter);
      if (selectedCampusId && selectedCampusId !== 'ALL') q.append('campusId', selectedCampusId);

      const res = await apiFetch(`/api/v1/academics/class-offerings?${q.toString()}`);
      if (res.success && res.data) {
        setOfferings(res.data.items || []);
        setTotalOfferings(res.data.total || 0);
        setTotalPages(res.data.totalPages || 1);
        if (res.data.summary) {
          setWorkloadSummary(res.data.summary);
        }
      } else {
        setError(res.message || 'Failed to fetch curriculum offerings');
      }
    } catch (err: any) {
      setError(err.message || 'Error communicating with curriculum API');
    } finally {
      setLoading(false);
    }
  }, [selectedSchoolId, selectedYearId, selectedStatus, selectedTypeFilter, selectedClassFilter, selectedArmFilter, selectedGroupFilter, selectedCampusId, page, pageSize]);

  // Fetch Reconciliation Report
  const fetchReconciliationReport = useCallback(async () => {
    if (!selectedSchoolId) return;

    setRecLoading(true);
    try {
      const q = new URLSearchParams({
        schoolId: selectedSchoolId,
        page: recPage.toString(),
        limit: '30',
      });

      if (selectedYearId) q.append('academicYearId', selectedYearId);
      if (reconciliationClassFilter && reconciliationClassFilter !== 'ALL') q.append('classId', reconciliationClassFilter);
      if (reconciliationFindingType && reconciliationFindingType !== 'ALL') q.append('findingType', reconciliationFindingType);

      const res = await apiFetch(`/api/v1/academics/class-offerings/reconciliation-report?${q.toString()}`);
      if (res.success && res.data) {
        setReconciliationMetrics(res.data.metrics || null);
        setReconciliationItems(res.data.items || []);
        setReconciliationTotal(res.data.total || 0);
        setRecTotalPages(res.data.totalPages || 1);
      }
    } catch (err: any) {
      console.error('Failed to load reconciliation report:', err);
    } finally {
      setRecLoading(false);
    }
  }, [selectedSchoolId, selectedYearId, reconciliationClassFilter, reconciliationFindingType, recPage]);

  // Fetch Subject Groups
  const fetchSubjectGroups = useCallback(async () => {
    if (!selectedSchoolId) return;
    try {
      const res = await apiFetch(`/api/v1/academics/subject-groups?schoolId=${selectedSchoolId}`);
      if (res.success && Array.isArray(res.data)) {
        setSubjectGroups(res.data);
      }
    } catch (err: any) {
      console.error('Failed to load subject groups:', err);
    }
  }, [selectedSchoolId]);

  // Trigger fetch when tab or filters change
  useEffect(() => {
    if (activeTab === 'offerings') {
      fetchOfferings();
    } else if (activeTab === 'reconciliation') {
      fetchReconciliationReport();
    } else if (activeTab === 'groups') {
      fetchSubjectGroups();
    }
  }, [activeTab, fetchOfferings, fetchReconciliationReport, fetchSubjectGroups]);

  // Filtered Offerings (Client-side Search filter)
  const displayedOfferings = useMemo(() => {
    if (!searchQuery.trim()) return offerings;
    const q = searchQuery.toLowerCase().trim();
    return offerings.filter(
      (o) =>
        o.subject?.name.toLowerCase().includes(q) ||
        o.subject?.code.toLowerCase().includes(q) ||
        o.class?.name.toLowerCase().includes(q) ||
        (o.classArm && o.classArm.name.toLowerCase().includes(q)) ||
        (o.subjectGroup && o.subjectGroup.name.toLowerCase().includes(q)) ||
        (o.notes && o.notes.toLowerCase().includes(q))
    );
  }, [offerings, searchQuery]);

  // Check if selected class in modal spans multiple campuses
  const targetClassForModal = useMemo(() => {
    return classes.find((c) => c.id === formClassId) || null;
  }, [classes, formClassId]);

  const classSpansMultipleCampuses = useMemo(() => {
    if (!targetClassForModal) return false;
    const campusIds = Array.from(
      new Set(targetClassForModal.arms.filter((a) => a.campusId).map((a) => a.campusId))
    );
    return campusIds.length > 1;
  }, [targetClassForModal]);

  // Handle Create Offering Submission
  const handleCreateOffering = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    // Validation
    if (!formAcademicYearId) {
      setFormError('Please select an academic session');
      return;
    }
    if (!formClassId) {
      setFormError('Please select a target class');
      return;
    }
    if (!formSubjectId) {
      setFormError('Please select a subject');
      return;
    }

    const periodsNum = parseInt(formPeriodsPerWeek, 10);
    if (isNaN(periodsNum) || periodsNum < 1) {
      setFormError('Periods per week must be a positive integer of at least 1');
      return;
    }

    if (formScope === 'ARM' && !formClassArmId) {
      setFormError('Please select an arm for arm-specific offerings');
      return;
    }

    if (formScope === 'CLASS_WIDE' && classSpansMultipleCampuses) {
      setFormError('Class arms span multiple campuses. Offerings must be arm-specific.');
      return;
    }

    setFormSubmitting(true);
    try {
      const payload: any = {
        academicYearId: formAcademicYearId,
        classId: formClassId,
        classArmId: formScope === 'ARM' ? formClassArmId : null,
        subjectId: formSubjectId,
        subjectGroupId: formSubjectGroupId || null,
        offeringType: formOfferingType,
        periodsPerWeek: periodsNum,
        notes: formNotes.trim() ? formNotes.trim() : undefined,
      };

      const res = await apiFetch(`/api/v1/academics/class-offerings?schoolId=${selectedSchoolId}`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      if (res.success) {
        setMessage('Class subject offering created successfully!');
        setIsCreateModalOpen(false);
        setFormNotes('');
        fetchOfferings();
        setTimeout(() => setMessage(null), 4000);
      } else {
        setFormError(res.message || 'Failed to create offering');
      }
    } catch (err: any) {
      if (err.statusCode === 409) {
        setFormError(
          'Mutual Exclusion Conflict: An active offering for this subject already exists in this scope, or a class-wide and arm-specific offering cannot coexist.'
        );
      } else {
        setFormError(err.message || 'Error submitting offering');
      }
    } finally {
      setFormSubmitting(false);
    }
  };

  // Handle Edit Offering Submission
  const handleUpdateOffering = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOffering) return;
    setFormError(null);

    const periodsNum = parseInt(formPeriodsPerWeek, 10);
    if (isNaN(periodsNum) || periodsNum < 1) {
      setFormError('Periods per week must be a positive integer of at least 1');
      return;
    }

    setFormSubmitting(true);
    try {
      const payload: any = {
        offeringType: formOfferingType,
        periodsPerWeek: periodsNum,
        subjectGroupId: formSubjectGroupId || null,
        notes: formNotes.trim() ? formNotes.trim() : null,
      };

      const res = await apiFetch(`/api/v1/academics/class-offerings/${selectedOffering.id}?schoolId=${selectedSchoolId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });

      if (res.success) {
        setMessage('Offering updated successfully!');
        setIsEditModalOpen(false);
        fetchOfferings();
        setTimeout(() => setMessage(null), 4000);
      } else {
        setFormError(res.message || 'Failed to update offering');
      }
    } catch (err: any) {
      setFormError(err.message || 'Error updating offering');
    } finally {
      setFormSubmitting(false);
    }
  };

  // Handle Lifecycle: Deactivate / Reactivate
  const handleToggleOfferingStatus = async (offering: ClassSubjectOfferingItem) => {
    const isActivating = offering.status === 'INACTIVE';
    const actionEndpoint = isActivating ? 'reactivate' : 'deactivate';

    try {
      const res = await apiFetch(`/api/v1/academics/class-offerings/${offering.id}/${actionEndpoint}?schoolId=${selectedSchoolId}`, {
        method: 'POST',
      });

      if (res.success) {
        setMessage(`Offering ${isActivating ? 'reactivated' : 'deactivated'} successfully!`);
        fetchOfferings();
        setTimeout(() => setMessage(null), 4000);
      } else {
        setError(res.message || `Failed to ${actionEndpoint} offering`);
      }
    } catch (err: any) {
      if (err.statusCode === 409) {
        setError('Collision Conflict: Cannot reactivate offering because a conflicting active offering already exists.');
      } else {
        setError(err.message || `Failed to ${actionEndpoint} offering`);
      }
      setTimeout(() => setError(null), 5000);
    }
  };

  // Handle Create / Edit Subject Group
  const handleSaveSubjectGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setGroupError(null);

    const name = groupName.trim();
    const code = groupCode.trim().toUpperCase();

    if (!name) {
      setGroupError('Group name is required');
      return;
    }
    if (!code) {
      setGroupError('Group code is required (e.g., SCI, ART, COMM)');
      return;
    }

    setGroupSubmitting(true);
    try {
      if (selectedGroup) {
        // Edit Mode
        const res = await apiFetch(`/api/v1/academics/subject-groups/${selectedGroup.id}?schoolId=${selectedSchoolId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name,
            code,
            description: groupDescription.trim() || undefined,
          }),
        });
        if (res.success) {
          setMessage('Subject group updated successfully!');
          setIsGroupModalOpen(false);
          fetchSubjectGroups();
          setTimeout(() => setMessage(null), 4000);
        } else {
          setGroupError(res.message || 'Failed to update group');
        }
      } else {
        // Create Mode
        const res = await apiFetch(`/api/v1/academics/subject-groups?schoolId=${selectedSchoolId}`, {
          method: 'POST',
          body: JSON.stringify({
            name,
            code,
            description: groupDescription.trim() || undefined,
          }),
        });
        if (res.success) {
          setMessage('Subject group created successfully!');
          setIsGroupModalOpen(false);
          fetchSubjectGroups();
          setTimeout(() => setMessage(null), 4000);
        } else {
          setGroupError(res.message || 'Failed to create group');
        }
      }
    } catch (err: any) {
      if (err.statusCode === 409) {
        setGroupError(`A subject group with this code or name already exists in this school.`);
      } else {
        setGroupError(err.message || 'Error saving subject group');
      }
    } finally {
      setGroupSubmitting(false);
    }
  };

  // Handle Archive Subject Group
  const handleArchiveGroup = async () => {
    if (!selectedGroup) return;
    try {
      const res = await apiFetch(`/api/v1/academics/subject-groups/${selectedGroup.id}/archive?schoolId=${selectedSchoolId}`, {
        method: 'POST',
      });
      if (res.success) {
        setMessage('Subject group archived successfully!');
        setIsConfirmArchiveOpen(false);
        fetchSubjectGroups();
        setTimeout(() => setMessage(null), 4000);
      } else {
        setError(res.message || 'Failed to archive group');
      }
    } catch (err: any) {
      setError(err.message || 'Error archiving subject group');
    }
  };

  // Open Edit Modal
  const openEditModal = (off: ClassSubjectOfferingItem) => {
    setSelectedOffering(off);
    setFormOfferingType(off.offeringType);
    setFormPeriodsPerWeek(off.periodsPerWeek.toString());
    setFormSubjectGroupId(off.subjectGroupId || '');
    setFormNotes(off.notes || '');
    setFormError(null);
    setIsEditModalOpen(true);
  };

  // Open Details Modal
  const openDetailModal = (off: ClassSubjectOfferingItem) => {
    setSelectedOffering(off);
    setIsDetailModalOpen(true);
  };

  // Helper Badge Colors
  const getTypeBadge = (type: string) => {
    switch (type) {
      case 'COMPULSORY':
        return {
          bg: 'rgba(245, 158, 11, 0.15)',
          color: '#FDE68A',
          border: '1px solid rgba(245, 158, 11, 0.4)',
          label: 'Compulsory',
        };
      case 'ELECTIVE':
        return {
          bg: 'rgba(99, 102, 241, 0.15)',
          color: '#C7D2FE',
          border: '1px solid rgba(99, 102, 241, 0.4)',
          label: 'Elective',
        };
      case 'REMEDIAL':
        return {
          bg: 'rgba(148, 163, 184, 0.15)',
          color: '#E2E8F0',
          border: '1px solid rgba(148, 163, 184, 0.4)',
          label: 'Remedial',
        };
      default:
        return {
          bg: 'rgba(255, 255, 255, 0.1)',
          color: '#FFF',
          border: '1px solid rgba(255, 255, 255, 0.2)',
          label: type,
        };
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
        <p style={{ color: 'var(--text-secondary)' }}>Loading session...</p>
      </main>
    );
  }

  return (
    <main style={{ minHeight: '100vh', padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.5rem', maxWidth: '1440px', margin: '0 auto' }}>
      
      {/* ------------------------------------------------------------- */}
      {/* 1. STATIONARY CONTROLS & HEADER */}
      {/* ------------------------------------------------------------- */}
      <header
        className="glass-panel"
        style={{
          padding: '1.25rem 1.5rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
          position: 'sticky',
          top: '0.75rem',
          zIndex: 30,
        }}
      >
        {/* Left: Back & Title */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <button
            onClick={() => router.push('/dashboard')}
            className="btn-secondary"
            style={{ padding: '0.5rem', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '10px' }}
            title="Return to Dashboard"
          >
            <ArrowLeft size={18} />
          </button>

          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <BookOpen size={20} color="var(--gold-glow)" />
              <h1 style={{ fontSize: '1.35rem', fontWeight: 800 }}>
                {isTeacherOnly ? (
                  <>My Class Curriculum <span className="gold-gradient-text">& Syllabi</span></>
                ) : (
                  <>Class Curriculum <span className="gold-gradient-text">& Offerings</span></>
                )}
              </h1>
              <span
                style={{
                  fontSize: '0.7rem',
                  padding: '2px 7px',
                  borderRadius: '6px',
                  background: 'rgba(217, 119, 6, 0.2)',
                  color: '#FDE68A',
                  border: '1px solid rgba(245, 158, 11, 0.4)',
                  fontWeight: 700,
                }}
              >
                {isTeacherOnly ? 'Assigned Cohorts View' : 'Step 5D.3'}
              </span>
            </div>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.82rem', marginTop: '2px' }}>
              {isTeacherOnly
                ? 'Curriculum syllabus workload and subject offerings for your assigned classes and cohorts.'
                : 'Curriculum Syllabus Demand, Workload Allocation & Academic Track Offerings'}
            </p>
          </div>
        </div>

        {/* Center/Right: Dropdowns & Action Buttons */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          {/* School Selector */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', background: 'var(--bg-input)', padding: '0.4rem 0.75rem', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
            <School size={15} color="var(--gold-glow)" />
            <select
              id="school-selector"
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
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', background: 'var(--bg-input)', padding: '0.4rem 0.75rem', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
            <Calendar size={15} color="#14B8A6" />
            <select
              id="session-selector"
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

          {/* Refresh Button */}
          <button
            id="refresh-btn"
            onClick={() => {
              if (activeTab === 'offerings') fetchOfferings();
              else if (activeTab === 'reconciliation') fetchReconciliationReport();
              else fetchSubjectGroups();
            }}
            className="btn-secondary"
            style={{ padding: '0.55rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            title="Refresh list"
          >
            <RefreshCw size={16} className={loading || recLoading ? 'animate-spin' : ''} />
          </button>

          {/* Create Offering Button (Administrators only) */}
          {isAdmin && (
            <button
              id="add-offering-btn"
              onClick={() => {
                setFormError(null);
                setIsCreateModalOpen(true);
              }}
              className="btn-primary"
              style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.55rem 1.15rem' }}
            >
              <Plus size={16} />
              <span>Add Offering</span>
            </button>
          )}
        </div>
      </header>

      {/* ------------------------------------------------------------- */}
      {/* 2. MODE NAVIGATION TABS */}
      {/* ------------------------------------------------------------- */}
      {activeTab === 'offerings' && selectedYearId && classes.length > 0 && (
        <div
          className="glass-panel"
          style={{
            padding: '1rem 1.25rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.75rem',
            border: '1px solid var(--border-subtle)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div>
              <div style={{ fontSize: '0.92rem', fontWeight: 700 }}>Class Pathway Configuration (Session-Scoped)</div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                Active pathways: {subjectGroups.filter((g) => g.status === 'ACTIVE').map((g) => `${g.name} (${g.code})`).join(', ') || 'None'}
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              <select
                className="input-field"
                style={{ width: 'auto', minWidth: '160px' }}
                value={pathwayConfigClassId}
                onChange={(e) => setPathwayConfigClassId(e.target.value)}
                aria-label="Pathway Configuration Class"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </select>
              <button
                type="button"
                className={requiresPathway ? 'btn-primary' : 'btn-secondary'}
                disabled={pathwayConfigLoading || pathwayConfigSaving}
                onClick={() => handleToggleClassPathway(!requiresPathway)}
                style={{ width: 'auto', padding: '0.45rem 0.9rem', fontSize: '0.8rem' }}
              >
                {pathwayConfigLoading
                  ? 'Loading...'
                  : pathwayConfigSaving
                    ? 'Saving...'
                    : requiresPathway
                      ? 'Pathway Required: ON'
                      : 'Pathway Required: OFF'}
              </button>
            </div>
          </div>
          {pathwayConfigMsg && (
            <div
              style={{
                fontSize: '0.8rem',
                color: pathwayConfigMsg.type === 'error' ? '#FCA5A5' : '#6EE7B7',
              }}
            >
              {pathwayConfigMsg.text}
            </div>
          )}
        </div>
      )}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
        <div style={{ display: 'flex', background: 'rgba(0, 0, 0, 0.3)', padding: '4px', borderRadius: '10px', border: '1px solid var(--border-subtle)' }}>
          <button
            id="tab-offerings-btn"
            onClick={() => setActiveTab('offerings')}
            style={{
              padding: '0.5rem 1.25rem',
              fontSize: '0.85rem',
              fontWeight: 700,
              borderRadius: '8px',
              border: 'none',
              cursor: 'pointer',
              background: activeTab === 'offerings' ? 'var(--gold-primary)' : 'transparent',
              color: activeTab === 'offerings' ? '#111827' : 'var(--text-secondary)',
              transition: 'all 0.2s ease',
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
            }}
          >
            <BookOpen size={16} />
            <span>{isTeacherOnly ? 'My Class Offerings' : 'Class Offerings'} ({totalOfferings})</span>
          </button>

          {isAdmin && (
            <>
              <button
                id="tab-reconciliation-btn"
                onClick={() => setActiveTab('reconciliation')}
                style={{
                  padding: '0.5rem 1.25rem',
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  borderRadius: '8px',
                  border: 'none',
                  cursor: 'pointer',
                  background: activeTab === 'reconciliation' ? 'var(--teal-primary)' : 'transparent',
                  color: activeTab === 'reconciliation' ? '#FFF' : 'var(--text-secondary)',
                  transition: 'all 0.2s ease',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                }}
              >
                <GitCompare size={16} />
                <span>Reconciliation Report</span>
              </button>

              <button
                id="tab-groups-btn"
                onClick={() => setActiveTab('groups')}
                style={{
                  padding: '0.5rem 1.25rem',
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  borderRadius: '8px',
                  border: 'none',
                  cursor: 'pointer',
                  background: activeTab === 'groups' ? 'var(--navy-accent)' : 'transparent',
                  color: activeTab === 'groups' ? '#FFF' : 'var(--text-secondary)',
                  transition: 'all 0.2s ease',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                }}
              >
                <Tag size={16} />
                <span>Subject Groups / Tracks ({subjectGroups.length})</span>
              </button>
            </>
          )}
        </div>

        {/* View Mode (Table vs Cards) for offerings tab */}
        {activeTab === 'offerings' && (
          <div style={{ display: 'flex', background: 'rgba(0, 0, 0, 0.25)', padding: '3px', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
            <button
              onClick={() => setViewMode('table')}
              style={{
                padding: '0.35rem 0.75rem',
                border: 'none',
                background: viewMode === 'table' ? 'var(--bg-card)' : 'transparent',
                color: viewMode === 'table' ? 'var(--gold-glow)' : 'var(--text-muted)',
                borderRadius: '6px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
                fontSize: '0.8rem',
                fontWeight: 600,
              }}
            >
              <List size={15} />
              <span>Table</span>
            </button>
            <button
              onClick={() => setViewMode('cards')}
              style={{
                padding: '0.35rem 0.75rem',
                border: 'none',
                background: viewMode === 'cards' ? 'var(--bg-card)' : 'transparent',
                color: viewMode === 'cards' ? 'var(--gold-glow)' : 'var(--text-muted)',
                borderRadius: '6px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
                fontSize: '0.8rem',
                fontWeight: 600,
              }}
            >
              <LayoutGrid size={15} />
              <span>Cards</span>
            </button>
          </div>
        )}
      </div>

      {/* ------------------------------------------------------------- */}
      {/* 3. NOTIFICATION & ERROR TOASTS */}
      {/* ------------------------------------------------------------- */}
      {message && (
        <div style={{ background: 'rgba(16, 185, 129, 0.15)', border: '1px solid #10B981', color: '#6EE7B7', padding: '0.75rem 1.25rem', borderRadius: '10px', display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.9rem', fontWeight: 600 }}>
          <CheckCircle2 size={18} />
          <span>{message}</span>
        </div>
      )}

      {error && (
        <div style={{ background: 'var(--danger-bg)', border: '1px solid var(--danger)', color: '#FCA5A5', padding: '0.75rem 1.25rem', borderRadius: '10px', display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.9rem', fontWeight: 600 }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* 4. WORKLOAD SUMMARY CARDS & 40-PERIOD ADVISORY BANNER */}
      {/* ------------------------------------------------------------- */}
      {activeTab === 'offerings' && workloadSummary && (
        <>
          {/* 40-Period Non-blocking Workload Advisory Notice */}
          {workloadSummary.exceedsGuideline && (
            <div
              style={{
                background: 'rgba(245, 158, 11, 0.12)',
                border: '1px solid #F59E0B',
                color: '#FDE68A',
                padding: '0.85rem 1.25rem',
                borderRadius: '12px',
                display: 'flex',
                alignItems: 'center',
                gap: '0.75rem',
                fontSize: '0.88rem',
                fontWeight: 600,
              }}
            >
              <AlertTriangle size={20} color="#F59E0B" style={{ flexShrink: 0 }} />
              <div>
                <span style={{ fontWeight: 800 }}>Compulsory Workload Advisory: </span>
                {workloadSummary.advisoryNotice ||
                  `Total compulsory syllabus workload (${workloadSummary.totalCompulsoryPeriods} periods/week) exceeds the standard 40-period schedule guideline. This is an informational advisory and does not block curriculum creation.`}
              </div>
            </div>
          )}

          {/* Metric Cards Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
            {/* Total Subjects */}
            <div className="glass-panel" style={{ padding: '1.25rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
              <div style={{ width: '42px', height: '42px', borderRadius: '10px', background: 'rgba(245, 158, 11, 0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#F59E0B' }}>
                <BookOpen size={20} />
              </div>
              <div>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', fontWeight: 600 }}>Total Offerings</p>
                <h3 style={{ fontSize: '1.45rem', fontWeight: 800 }}>{totalOfferings}</h3>
              </div>
            </div>

            {/* Compulsory Workload */}
            <div className="glass-panel" style={{ padding: '1.25rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
              <div style={{ width: '42px', height: '42px', borderRadius: '10px', background: 'rgba(20, 184, 166, 0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#14B8A6' }}>
                <Clock size={20} />
              </div>
              <div>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', fontWeight: 600 }}>Compulsory Workload</p>
                <h3 style={{ fontSize: '1.45rem', fontWeight: 800 }}>
                  {workloadSummary.totalCompulsoryPeriods} <span style={{ fontSize: '0.85rem', fontWeight: 500, color: 'var(--text-secondary)' }}>periods/wk</span>
                </h3>
              </div>
            </div>

            {/* Active Classes */}
            <div className="glass-panel" style={{ padding: '1.25rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
              <div style={{ width: '42px', height: '42px', borderRadius: '10px', background: 'rgba(99, 102, 241, 0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#818CF8' }}>
                <GraduationCap size={20} />
              </div>
              <div>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', fontWeight: 600 }}>Configured Classes</p>
                <h3 style={{ fontSize: '1.45rem', fontWeight: 800 }}>{classes.length}</h3>
              </div>
            </div>

            {/* Subject Groups / Tracks */}
            <div className="glass-panel" style={{ padding: '1.25rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
              <div style={{ width: '42px', height: '42px', borderRadius: '10px', background: 'rgba(236, 72, 153, 0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#F472B6' }}>
                <Tag size={20} />
              </div>
              <div>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', fontWeight: 600 }}>Subject Groups</p>
                <h3 style={{ fontSize: '1.45rem', fontWeight: 800 }}>{subjectGroups.filter((g) => g.status === 'ACTIVE').length}</h3>
              </div>
            </div>
          </div>
        </>
      )}

      {/* ------------------------------------------------------------- */}
      {/* 5. TAB VIEW: CLASS OFFERINGS */}
      {/* ------------------------------------------------------------- */}
      {activeTab === 'offerings' && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {/* Filters Bar */}
          <div className="glass-panel" style={{ padding: '1rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
              {/* Status Tabs */}
              <div style={{ display: 'flex', background: 'rgba(0, 0, 0, 0.25)', padding: '3px', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                {['ACTIVE', 'INACTIVE', 'ALL'].map((st) => (
                  <button
                    key={st}
                    onClick={() => {
                      setSelectedStatus(st);
                      setPage(1);
                    }}
                    style={{
                      padding: '0.35rem 0.9rem',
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

              {/* Search Bar */}
              <div style={{ flex: 1, minWidth: '220px', maxWidth: '360px', position: 'relative' }}>
                <Search size={16} color="var(--text-muted)" style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)' }} />
                <input
                  id="search-input"
                  type="text"
                  placeholder="Filter subjects, classes, codes..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '0.45rem 0.75rem 0.45rem 2.2rem',
                    background: 'var(--bg-input)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: '8px',
                    color: 'var(--text-primary)',
                    fontSize: '0.85rem',
                    outline: 'none',
                  }}
                />
              </div>
            </div>

            {/* Secondary Select Dropdowns */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', paddingTop: '0.5rem', borderTop: '1px solid var(--border-subtle)' }}>
              {/* Campus Filter */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', background: 'var(--bg-input)', padding: '0.35rem 0.75rem', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                <School size={14} color="var(--text-muted)" />
                <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>Campus:</span>
                <select
                  id="curriculum-campus-filter"
                  value={selectedCampusId}
                  onChange={(e) => {
                    setSelectedCampusId(e.target.value);
                    setPage(1);
                  }}
                  style={{ background: 'transparent', border: 'none', color: 'var(--text-primary)', fontSize: '0.82rem', fontWeight: 600, outline: 'none' }}
                >
                  <option value="ALL" style={{ background: '#111827', color: '#FFF' }}>All Campuses</option>
                  {campuses.map((c) => (
                    <option key={c.id} value={c.id} style={{ background: '#111827', color: '#FFF' }}>{c.name}</option>
                  ))}
                </select>
              </div>

              {/* Class Filter */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', background: 'var(--bg-input)', padding: '0.35rem 0.75rem', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                <Filter size={14} color="var(--text-muted)" />
                <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>Class:</span>
                <select
                  value={selectedClassFilter}
                  onChange={(e) => {
                    setSelectedClassFilter(e.target.value);
                    setSelectedArmFilter('ALL');
                    setPage(1);
                  }}
                  style={{ background: 'transparent', border: 'none', color: 'var(--text-primary)', fontSize: '0.82rem', fontWeight: 600, outline: 'none' }}
                >
                  <option value="ALL" style={{ background: '#111827', color: '#FFF' }}>All Classes</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id} style={{ background: '#111827', color: '#FFF' }}>{c.name}</option>
                  ))}
                </select>
              </div>

              {/* Arm Filter (active if class selected) */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', background: 'var(--bg-input)', padding: '0.35rem 0.75rem', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                <Layers size={14} color="var(--text-muted)" />
                <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>Scope:</span>
                <select
                  value={selectedArmFilter}
                  onChange={(e) => {
                    setSelectedArmFilter(e.target.value);
                    setPage(1);
                  }}
                  style={{ background: 'transparent', border: 'none', color: 'var(--text-primary)', fontSize: '0.82rem', fontWeight: 600, outline: 'none' }}
                >
                  <option value="ALL" style={{ background: '#111827', color: '#FFF' }}>All Scopes</option>
                  <option value="CLASS_WIDE" style={{ background: '#111827', color: '#FFF' }}>Class-Wide Only</option>
                  {selectedClassFilter !== 'ALL' &&
                    classes
                      .find((c) => c.id === selectedClassFilter)
                      ?.arms
                      .filter((a) => selectedCampusId === 'ALL' || a.campusId === selectedCampusId)
                      .map((a) => (
                        <option key={a.id} value={a.id} style={{ background: '#111827', color: '#FFF' }}>
                          Arm: {a.name} ({a.campus?.name || 'Station'})
                        </option>
                      ))}
                </select>
              </div>

              {/* Offering Type Filter */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', background: 'var(--bg-input)', padding: '0.35rem 0.75rem', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>Type:</span>
                <select
                  value={selectedTypeFilter}
                  onChange={(e) => {
                    setSelectedTypeFilter(e.target.value);
                    setPage(1);
                  }}
                  style={{ background: 'transparent', border: 'none', color: 'var(--text-primary)', fontSize: '0.82rem', fontWeight: 600, outline: 'none' }}
                >
                  <option value="ALL" style={{ background: '#111827', color: '#FFF' }}>All Types</option>
                  <option value="COMPULSORY" style={{ background: '#111827', color: '#FFF' }}>Compulsory</option>
                  <option value="ELECTIVE" style={{ background: '#111827', color: '#FFF' }}>Elective</option>
                  <option value="REMEDIAL" style={{ background: '#111827', color: '#FFF' }}>Remedial</option>
                </select>
              </div>

              {/* Subject Group Filter */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', background: 'var(--bg-input)', padding: '0.35rem 0.75rem', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                <Tag size={14} color="var(--text-muted)" />
                <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>Group:</span>
                <select
                  value={selectedGroupFilter}
                  onChange={(e) => {
                    setSelectedGroupFilter(e.target.value);
                    setPage(1);
                  }}
                  style={{ background: 'transparent', border: 'none', color: 'var(--text-primary)', fontSize: '0.82rem', fontWeight: 600, outline: 'none' }}
                >
                  <option value="ALL" style={{ background: '#111827', color: '#FFF' }}>All Groups</option>
                  {subjectGroups.map((g) => (
                    <option key={g.id} value={g.id} style={{ background: '#111827', color: '#FFF' }}>{g.name} ({g.code})</option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Offerings Table Mode */}
          {viewMode === 'table' ? (
            <div className="glass-panel" style={{ overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
              <div style={{ overflowX: 'auto', maxHeight: '680px' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.88rem' }}>
                  <thead
                    style={{
                      background: 'var(--bg-table-header)',
                      position: 'sticky',
                      top: 0,
                      zIndex: 10,
                      borderBottom: '1px solid var(--border-card)',
                    }}
                  >
                    <tr>
                      <th style={{ padding: '0.85rem 1rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Subject</th>
                      <th style={{ padding: '0.85rem 1rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Class & Scope</th>
                      <th style={{ padding: '0.85rem 1rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Track / Group</th>
                      <th style={{ padding: '0.85rem 1rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Type</th>
                      <th style={{ padding: '0.85rem 1rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Weekly Workload</th>
                      <th style={{ padding: '0.85rem 1rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Status</th>
                      <th style={{ padding: '0.85rem 1rem', fontWeight: 700, color: 'var(--text-secondary)', textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <tr>
                        <td colSpan={7} style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                          Loading curriculum offerings...
                        </td>
                      </tr>
                    ) : displayedOfferings.length === 0 ? (
                      <tr>
                        <td colSpan={7} style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                          {isTeacherOnly
                            ? 'No curriculum offerings found for your assigned classes in this academic session.'
                            : 'No curriculum offerings found matching the selected filters.'}
                        </td>
                      </tr>
                    ) : (
                      displayedOfferings.map((off) => {
                        const typeBadge = getTypeBadge(off.offeringType);
                        return (
                          <tr
                            key={off.id}
                            style={{
                              borderBottom: '1px solid var(--border-subtle)',
                              transition: 'background 0.15s ease',
                              opacity: off.status === 'INACTIVE' ? 0.65 : 1,
                            }}
                            onMouseEnter={(e) => (e.currentTarget.style.background = 'rgba(255, 255, 255, 0.02)')}
                            onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                          >
                            {/* Subject */}
                            <td style={{ padding: '0.85rem 1rem' }}>
                              <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{off.subject?.name}</div>
                              <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{off.subject?.code}</div>
                            </td>

                            {/* Class & Scope */}
                            <td style={{ padding: '0.85rem 1rem' }}>
                              <div style={{ fontWeight: 600 }}>{off.class?.name}</div>
                              {off.classArmId ? (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', marginTop: '3px' }}>
                                  <span style={{ fontSize: '0.72rem', padding: '2px 6px', borderRadius: '4px', background: 'rgba(20, 184, 166, 0.15)', color: '#5EEAD4', border: '1px solid rgba(20, 184, 166, 0.3)', width: 'fit-content' }}>
                                    Arm: {off.classArm?.name}
                                  </span>
                                  {off.classArm?.campus && (
                                    <span style={{ fontSize: '0.7rem', color: 'var(--teal-accent)', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                                      <School size={11} />
                                      {off.classArm.campus.name}
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span style={{ fontSize: '0.72rem', padding: '2px 6px', borderRadius: '4px', background: 'rgba(245, 158, 11, 0.15)', color: '#FDE68A', border: '1px solid rgba(245, 158, 11, 0.3)', display: 'inline-block', marginTop: '3px' }}>
                                  All Arms (Class-Wide)
                                </span>
                              )}
                            </td>

                            {/* Subject Group */}
                            <td style={{ padding: '0.85rem 1rem' }}>
                              {off.subjectGroup ? (
                                <span style={{ fontSize: '0.75rem', padding: '2px 7px', borderRadius: '6px', background: 'rgba(99, 102, 241, 0.12)', color: '#A5B4FC', border: '1px solid rgba(99, 102, 241, 0.3)' }}>
                                  {off.subjectGroup.name}
                                </span>
                              ) : (
                                <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>—</span>
                              )}
                            </td>

                            {/* Type */}
                            <td style={{ padding: '0.85rem 1rem' }}>
                              <span style={{ fontSize: '0.75rem', padding: '3px 8px', borderRadius: '6px', background: typeBadge.bg, color: typeBadge.color, border: typeBadge.border, fontWeight: 700 }}>
                                {typeBadge.label}
                              </span>
                            </td>

                            {/* Workload */}
                            <td style={{ padding: '0.85rem 1rem' }}>
                              <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                                <Clock size={14} color="var(--gold-glow)" />
                                <span>{off.periodsPerWeek}</span>
                                <span style={{ fontSize: '0.75rem', fontWeight: 500, color: 'var(--text-secondary)' }}>periods/wk</span>
                              </div>
                            </td>

                            {/* Status */}
                            <td style={{ padding: '0.85rem 1rem' }}>
                              {off.status === 'ACTIVE' ? (
                                <span style={{ fontSize: '0.72rem', padding: '2px 7px', borderRadius: '4px', background: 'var(--success-bg)', color: '#6EE7B7', border: '1px solid #10B981', fontWeight: 700 }}>
                                  Active
                                </span>
                              ) : (
                                <span style={{ fontSize: '0.72rem', padding: '2px 7px', borderRadius: '4px', background: 'rgba(100, 116, 139, 0.2)', color: '#94A3B8', border: '1px solid #64748B', fontWeight: 700 }}>
                                  Inactive
                                </span>
                              )}
                            </td>

                            {/* Actions */}
                            <td style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                                <button
                                  onClick={() => openDetailModal(off)}
                                  className="btn-secondary"
                                  style={{ padding: '0.35rem', borderRadius: '6px' }}
                                  title="View Details"
                                >
                                  <Eye size={15} />
                                </button>

                                {isAdmin && (
                                  <>
                                    <button
                                      onClick={() => openEditModal(off)}
                                      className="btn-secondary"
                                      style={{ padding: '0.35rem', borderRadius: '6px' }}
                                      title="Edit Offering"
                                    >
                                      <Edit2 size={15} />
                                    </button>

                                    <button
                                      onClick={() => handleToggleOfferingStatus(off)}
                                      className="btn-secondary"
                                      style={{
                                        padding: '0.35rem',
                                        borderRadius: '6px',
                                        color: off.status === 'ACTIVE' ? '#F87171' : '#34D399',
                                        borderColor: off.status === 'ACTIVE' ? 'rgba(239, 68, 68, 0.3)' : 'rgba(16, 185, 129, 0.3)',
                                      }}
                                      title={off.status === 'ACTIVE' ? 'Deactivate Offering' : 'Reactivate Offering'}
                                    >
                                      {off.status === 'ACTIVE' ? <PowerOff size={15} /> : <RotateCcw size={15} />}
                                    </button>
                                  </>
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
              <div style={{ padding: '0.85rem 1.25rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: '1px solid var(--border-subtle)', background: 'var(--bg-input)' }}>
                <span style={{ color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
                  Showing {displayedOfferings.length} of {totalOfferings} offerings (Page {page} of {totalPages})
                </span>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <button
                    disabled={page <= 1}
                    onClick={() => setPage(page - 1)}
                    className="btn-secondary"
                    style={{ padding: '0.35rem 0.75rem', fontSize: '0.8rem', opacity: page <= 1 ? 0.5 : 1 }}
                  >
                    <ChevronLeft size={16} />
                    <span>Previous</span>
                  </button>

                  <button
                    disabled={page >= totalPages}
                    onClick={() => setPage(page + 1)}
                    className="btn-secondary"
                    style={{ padding: '0.35rem 0.75rem', fontSize: '0.8rem', opacity: page >= totalPages ? 0.5 : 1 }}
                  >
                    <span>Next</span>
                    <ChevronRight size={16} />
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* Cards View for Mobile Viewports */
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '1rem' }}>
              {displayedOfferings.map((off) => {
                const typeBadge = getTypeBadge(off.offeringType);
                return (
                  <div key={off.id} className="glass-panel" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <div>
                        <h4 style={{ fontSize: '1.05rem', fontWeight: 700 }}>{off.subject?.name}</h4>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{off.subject?.code}</span>
                      </div>
                      <span style={{ fontSize: '0.72rem', padding: '2px 7px', borderRadius: '4px', background: typeBadge.bg, color: typeBadge.color, border: typeBadge.border, fontWeight: 700 }}>
                        {typeBadge.label}
                      </span>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', fontSize: '0.82rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: 'var(--text-secondary)' }}>Class:</span>
                        <span style={{ fontWeight: 600 }}>{off.class?.name}</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ color: 'var(--text-secondary)' }}>Scope:</span>
                        <div style={{ textAlign: 'right' }}>
                          <span style={{ fontWeight: 600, color: off.classArmId ? '#5EEAD4' : '#FDE68A' }}>
                            {off.classArmId ? `Arm: ${off.classArm?.name}` : 'Class-Wide'}
                          </span>
                          {off.classArm?.campus && (
                            <div style={{ fontSize: '0.7rem', color: 'var(--teal-accent)' }}>
                              ({off.classArm.campus.name})
                            </div>
                          )}
                        </div>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: 'var(--text-secondary)' }}>Workload:</span>
                        <span style={{ fontWeight: 700 }}>{off.periodsPerWeek} periods/wk</span>
                      </div>
                      {off.subjectGroup && (
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span style={{ color: 'var(--text-secondary)' }}>Group:</span>
                          <span style={{ fontWeight: 600, color: '#A5B4FC' }}>{off.subjectGroup.name}</span>
                        </div>
                      )}
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '0.75rem', borderTop: '1px solid var(--border-subtle)' }}>
                      <span style={{ fontSize: '0.72rem', color: off.status === 'ACTIVE' ? '#34D399' : '#94A3B8', fontWeight: 700 }}>
                        ● {off.status}
                      </span>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <button onClick={() => openDetailModal(off)} className="btn-secondary" style={{ padding: '0.4rem', minHeight: '42px', minWidth: '42px' }} title="View Details">
                          <Eye size={16} />
                        </button>
                        {isAdmin && (
                          <>
                            <button onClick={() => openEditModal(off)} className="btn-secondary" style={{ padding: '0.4rem', minHeight: '42px', minWidth: '42px' }} title="Edit Offering">
                              <Edit2 size={16} />
                            </button>
                            <button
                              onClick={() => handleToggleOfferingStatus(off)}
                              className="btn-secondary"
                              style={{
                                padding: '0.4rem',
                                minHeight: '42px',
                                minWidth: '42px',
                                color: off.status === 'ACTIVE' ? '#F87171' : '#34D399',
                              }}
                              title={off.status === 'ACTIVE' ? 'Deactivate Offering' : 'Reactivate Offering'}
                            >
                              {off.status === 'ACTIVE' ? <PowerOff size={16} /> : <RotateCcw size={16} />}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* ------------------------------------------------------------- */}
      {/* 6. TAB VIEW: RECONCILIATION REPORT */}
      {/* ------------------------------------------------------------- */}
      {activeTab === 'reconciliation' && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Header & Metrics Overview */}
          {reconciliationMetrics && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem' }}>
              <div className="glass-panel" style={{ padding: '1rem' }}>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.75rem' }}>Total Demand</p>
                <h4 style={{ fontSize: '1.25rem', fontWeight: 800 }}>{reconciliationMetrics.totalOfferings}</h4>
              </div>
              <div className="glass-panel" style={{ padding: '1rem' }}>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.75rem' }}>Total Staffing</p>
                <h4 style={{ fontSize: '1.25rem', fontWeight: 800 }}>{reconciliationMetrics.totalAssignments}</h4>
              </div>
              <div className="glass-panel" style={{ padding: '1rem', borderLeft: '3px solid #10B981' }}>
                <p style={{ color: '#6EE7B7', fontSize: '0.75rem' }}>Matched</p>
                <h4 style={{ fontSize: '1.25rem', fontWeight: 800 }}>{reconciliationMetrics.matchedCount}</h4>
              </div>
              <div className="glass-panel" style={{ padding: '1rem', borderLeft: '3px solid #F59E0B' }}>
                <p style={{ color: '#FDE68A', fontSize: '0.75rem' }}>Unassigned Offerings</p>
                <h4 style={{ fontSize: '1.25rem', fontWeight: 800 }}>{reconciliationMetrics.unassignedOfferingsCount}</h4>
              </div>
              <div className="glass-panel" style={{ padding: '1rem', borderLeft: '3px solid #818CF8' }}>
                <p style={{ color: '#C7D2FE', fontSize: '0.75rem' }}>Unconfigured Demand</p>
                <h4 style={{ fontSize: '1.25rem', fontWeight: 800 }}>{reconciliationMetrics.unconfiguredAssignmentsCount}</h4>
              </div>
              <div className="glass-panel" style={{ padding: '1rem', borderLeft: '3px solid #60A5FA' }}>
                <p style={{ color: '#93C5FD', fontSize: '0.75rem' }}>Co-Teaching (Valid)</p>
                <h4 style={{ fontSize: '1.25rem', fontWeight: 800 }}>{reconciliationMetrics.coTeachingCount}</h4>
              </div>
            </div>
          )}

          {/* Reconciliation Filter Controls */}
          <div className="glass-panel" style={{ padding: '0.85rem 1.25rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', background: 'var(--bg-input)', padding: '0.35rem 0.75rem', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>Finding Type:</span>
                <select
                  value={reconciliationFindingType}
                  onChange={(e) => {
                    setReconciliationFindingType(e.target.value);
                    setRecPage(1);
                  }}
                  style={{ background: 'transparent', border: 'none', color: 'var(--text-primary)', fontSize: '0.82rem', fontWeight: 600, outline: 'none' }}
                >
                  <option value="ALL" style={{ background: '#111827', color: '#FFF' }}>All Findings ({reconciliationTotal})</option>
                  <option value="MATCHED" style={{ background: '#111827', color: '#FFF' }}>Matched (Demand & Supply)</option>
                  <option value="UNASSIGNED_OFFERING" style={{ background: '#111827', color: '#FFF' }}>Unassigned Offering (Staffing Gap)</option>
                  <option value="UNCONFIGURED_ASSIGNMENT" style={{ background: '#111827', color: '#FFF' }}>Unconfigured Assignment (Syllabus Missing)</option>
                  <option value="STAFF_CAMPUS_MISMATCH" style={{ background: '#111827', color: '#FFF' }}>Campus Allocation Mismatch</option>
                  <option value="LEGITIMATE_CO_TEACHING" style={{ background: '#111827', color: '#FFF' }}>Co-Teaching (Multi-Instructor)</option>
                </select>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', background: 'var(--bg-input)', padding: '0.35rem 0.75rem', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>Class:</span>
                <select
                  value={reconciliationClassFilter}
                  onChange={(e) => {
                    setReconciliationClassFilter(e.target.value);
                    setRecPage(1);
                  }}
                  style={{ background: 'transparent', border: 'none', color: 'var(--text-primary)', fontSize: '0.82rem', fontWeight: 600, outline: 'none' }}
                >
                  <option value="ALL" style={{ background: '#111827', color: '#FFF' }}>All Classes</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id} style={{ background: '#111827', color: '#FFF' }}>{c.name}</option>
                  ))}
                </select>
              </div>
            </div>

            <button onClick={fetchReconciliationReport} className="btn-secondary" style={{ padding: '0.45rem 0.9rem', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <RefreshCw size={14} className={recLoading ? 'animate-spin' : ''} />
              <span>Re-analyze</span>
            </button>
          </div>

          {/* Reconciliation Findings Ledger */}
          <div className="glass-panel" style={{ overflow: 'hidden' }}>
            <div style={{ overflowX: 'auto', maxHeight: '650px' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.88rem' }}>
                <thead style={{ background: 'var(--bg-table-header)', position: 'sticky', top: 0, zIndex: 10, borderBottom: '1px solid var(--border-card)' }}>
                  <tr>
                    <th style={{ padding: '0.85rem 1rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Subject & Cohort</th>
                    <th style={{ padding: '0.85rem 1rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Demand Status</th>
                    <th style={{ padding: '0.85rem 1rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Staffing / Teachers</th>
                    <th style={{ padding: '0.85rem 1rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Campus & Structural Status</th>
                  </tr>
                </thead>
                <tbody>
                  {recLoading ? (
                    <tr>
                      <td colSpan={4} style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                        Evaluating reconciliation engine...
                      </td>
                    </tr>
                  ) : reconciliationItems.length === 0 ? (
                    <tr>
                      <td colSpan={4} style={{ padding: '3rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                        No reconciliation findings recorded.
                      </td>
                    </tr>
                  ) : (
                    reconciliationItems.map((rec) => (
                      <tr key={rec.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                        {/* Subject & Cohort */}
                        <td style={{ padding: '0.85rem 1rem' }}>
                          <div style={{ fontWeight: 700 }}>{rec.subjectName} ({rec.subjectCode})</div>
                          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                            {rec.className} &bull; <span style={{ color: rec.classArmId ? '#5EEAD4' : '#FDE68A' }}>{rec.armName}</span>
                          </div>
                        </td>

                        {/* Demand Status */}
                        <td style={{ padding: '0.85rem 1rem' }}>
                          {rec.findings.curriculum === 'MATCHED' && (
                            <span style={{ fontSize: '0.72rem', padding: '3px 8px', borderRadius: '4px', background: 'var(--success-bg)', color: '#6EE7B7', border: '1px solid #10B981', fontWeight: 700 }}>
                              ✓ Demand Matched
                            </span>
                          )}
                          {rec.findings.curriculum === 'UNASSIGNED_OFFERING' && (
                            <span style={{ fontSize: '0.72rem', padding: '3px 8px', borderRadius: '4px', background: 'rgba(245, 158, 11, 0.15)', color: '#FDE68A', border: '1px solid #F59E0B', fontWeight: 700 }}>
                              ⚠ Staffing Gap (Unassigned)
                            </span>
                          )}
                          {rec.findings.curriculum === 'UNCONFIGURED_ASSIGNMENT' && (
                            <span style={{ fontSize: '0.72rem', padding: '3px 8px', borderRadius: '4px', background: 'rgba(129, 140, 248, 0.15)', color: '#C7D2FE', border: '1px solid #818CF8', fontWeight: 700 }}>
                              ⓘ Assignment Without Offering
                            </span>
                          )}
                          {rec.periodsPerWeek && (
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                              Required: {rec.periodsPerWeek} periods/wk
                            </div>
                          )}
                        </td>

                        {/* Staffing / Teachers */}
                        <td style={{ padding: '0.85rem 1rem' }}>
                          {rec.assignedTeachers.length === 0 ? (
                            <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>No teacher assigned</span>
                          ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                              {rec.assignedTeachers.map((t) => (
                                <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem' }}>
                                  <Users size={14} color="var(--teal-accent)" />
                                  <span style={{ fontWeight: 600 }}>{t.teacherName}</span>
                                  <span style={{ fontSize: '0.68rem', padding: '1px 5px', borderRadius: '3px', background: 'rgba(255, 255, 255, 0.1)', color: 'var(--text-secondary)' }}>
                                    {t.role}
                                  </span>
                                </div>
                              ))}
                              {rec.findings.coTeaching === 'LEGITIMATE_CO_TEACHING' && (
                                <span style={{ fontSize: '0.68rem', color: '#60A5FA', fontWeight: 700 }}>
                                  ★ Legitimate Collaborative Instruction
                                </span>
                              )}
                            </div>
                          )}
                        </td>

                        {/* Campus & Structural Status */}
                        <td style={{ padding: '0.85rem 1rem' }}>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                            {rec.findings.staffing === 'STAFF_CAMPUS_MISMATCH' && (
                              <span style={{ fontSize: '0.72rem', padding: '2px 7px', borderRadius: '4px', background: 'var(--danger-bg)', color: '#FCA5A5', border: '1px solid var(--danger)', fontWeight: 700 }}>
                                ✖ Teacher Lacks Campus Allocation
                              </span>
                            )}
                            {rec.findings.structure === 'INACTIVE_STRUCTURE' && (
                              <span style={{ fontSize: '0.72rem', padding: '2px 7px', borderRadius: '4px', background: 'rgba(100, 116, 139, 0.2)', color: '#94A3B8', border: '1px solid #64748B', fontWeight: 700 }}>
                                Inactive Subject / Cohort
                              </span>
                            )}
                            {rec.findings.staffing === 'STAFF_CAMPUS_ELIGIBLE' && rec.findings.structure === 'STRUCTURE_VALID' && (
                              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                Structure & Campus Valid
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Reconciliation Pagination */}
            <div style={{ padding: '0.85rem 1.25rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: '1px solid var(--border-subtle)', background: 'var(--bg-input)' }}>
              <span style={{ color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
                Showing {reconciliationItems.length} findings (Page {recPage} of {recTotalPages})
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <button disabled={recPage <= 1} onClick={() => setRecPage(recPage - 1)} className="btn-secondary" style={{ padding: '0.35rem 0.75rem', fontSize: '0.8rem', opacity: recPage <= 1 ? 0.5 : 1 }}>
                  <ChevronLeft size={16} />
                  <span>Previous</span>
                </button>
                <button disabled={recPage >= recTotalPages} onClick={() => setRecPage(recPage + 1)} className="btn-secondary" style={{ padding: '0.35rem 0.75rem', fontSize: '0.8rem', opacity: recPage >= recTotalPages ? 0.5 : 1 }}>
                  <span>Next</span>
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ------------------------------------------------------------- */}
      {/* 7. TAB VIEW: SUBJECT GROUPS / TRACKS */}
      {/* ------------------------------------------------------------- */}
      {activeTab === 'groups' && (
        <section style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
            <div>
              <h3 style={{ fontSize: '1.15rem', fontWeight: 700 }}>Curriculum Subject Groups</h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.82rem' }}>
                School-wide academic categories (Sciences, Arts, Commercial) for syllabus organization
              </p>
            </div>

            {!isCampusRestricted && (
              <button
                id="add-group-btn"
                onClick={() => {
                  setSelectedGroup(null);
                  setGroupName('');
                  setGroupCode('');
                  setGroupDescription('');
                  setGroupError(null);
                  setIsGroupModalOpen(true);
                }}
                className="btn-primary"
                style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.55rem 1.15rem' }}
              >
                <Plus size={16} />
                <span>New Subject Group</span>
              </button>
            )}
          </div>

          {isCampusRestricted && (
            <div style={{ background: 'rgba(245, 158, 11, 0.1)', border: '1px solid rgba(245, 158, 11, 0.3)', color: '#FDE68A', padding: '0.75rem 1.25rem', borderRadius: '10px', fontSize: '0.85rem' }}>
              ℹ Notice: Subject groups are school-wide academic categories. Campus-restricted administrators have read-only access.
            </div>
          )}

          {/* Groups Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '1rem' }}>
            {subjectGroups.map((group) => (
              <div key={group.id} className="glass-panel" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.85rem', opacity: group.status === 'ARCHIVED' ? 0.6 : 1 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div>
                    <h4 style={{ fontSize: '1.1rem', fontWeight: 800 }}>{group.name}</h4>
                    <span style={{ fontSize: '0.75rem', padding: '2px 6px', borderRadius: '4px', background: 'rgba(255, 255, 255, 0.08)', color: 'var(--gold-glow)', fontWeight: 700 }}>
                      Code: {group.code}
                    </span>
                  </div>
                  <span style={{ fontSize: '0.72rem', padding: '2px 7px', borderRadius: '4px', background: group.status === 'ACTIVE' ? 'var(--success-bg)' : 'rgba(100, 116, 139, 0.2)', color: group.status === 'ACTIVE' ? '#6EE7B7' : '#94A3B8', border: '1px solid', borderColor: group.status === 'ACTIVE' ? '#10B981' : '#64748B', fontWeight: 700 }}>
                    {group.status}
                  </span>
                </div>

                <p style={{ color: 'var(--text-secondary)', fontSize: '0.82rem', minHeight: '36px' }}>
                  {group.description || 'No description provided.'}
                </p>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '0.75rem', borderTop: '1px solid var(--border-subtle)' }}>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    Created: {new Date(group.createdAt).toLocaleDateString()}
                  </span>

                  {!isCampusRestricted && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <button
                        onClick={() => {
                          setSelectedGroup(group);
                          setGroupName(group.name);
                          setGroupCode(group.code);
                          setGroupDescription(group.description || '');
                          setGroupError(null);
                          setIsGroupModalOpen(true);
                        }}
                        className="btn-secondary"
                        style={{ padding: '0.35rem 0.65rem', fontSize: '0.78rem' }}
                      >
                        <Edit2 size={13} />
                        <span>Edit</span>
                      </button>

                      {group.status === 'ACTIVE' && (
                        <button
                          onClick={() => {
                            setSelectedGroup(group);
                            setIsConfirmArchiveOpen(true);
                          }}
                          className="btn-secondary"
                          style={{ padding: '0.35rem 0.65rem', fontSize: '0.78rem', color: '#F87171', borderColor: 'rgba(239, 68, 68, 0.3)' }}
                        >
                          <Archive size={13} />
                          <span>Archive</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ------------------------------------------------------------- */}
      {/* 8. MODAL: CREATE OFFERING */}
      {/* ------------------------------------------------------------- */}
      {isCreateModalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0, 0, 0, 0.75)', backdropFilter: 'blur(8px)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '580px', maxHeight: '90vh', overflowY: 'auto', padding: '1.75rem', display: 'flex', flexDirection: 'column', gap: '1.25rem', border: '1px solid var(--border-card)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Plus size={20} color="var(--gold-glow)" />
                <h3 style={{ fontSize: '1.2rem', fontWeight: 800 }}>Add Subject Offering</h3>
              </div>
              <button onClick={() => setIsCreateModalOpen(false)} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            {formError && (
              <div style={{ background: 'var(--danger-bg)', border: '1px solid var(--danger)', color: '#FCA5A5', padding: '0.75rem 1rem', borderRadius: '8px', fontSize: '0.85rem' }}>
                {formError}
              </div>
            )}

            <form onSubmit={handleCreateOffering} style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
              {/* Academic Session */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>Academic Session *</label>
                <select
                  value={formAcademicYearId}
                  onChange={(e) => setFormAcademicYearId(e.target.value)}
                  style={{ width: '100%', padding: '0.55rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', outline: 'none' }}
                >
                  {academicYears.map((y) => (
                    <option key={y.id} value={y.id} style={{ background: '#111827', color: '#FFF' }}>{y.name}</option>
                  ))}
                </select>
              </div>

              {/* Class */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>Target Class *</label>
                <select
                  id="class-selector"
                  value={formClassId}
                  onChange={(e) => {
                    setFormClassId(e.target.value);
                    setFormClassArmId('');
                  }}
                  style={{ width: '100%', padding: '0.55rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', outline: 'none' }}
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.id} style={{ background: '#111827', color: '#FFF' }}>{c.name}</option>
                  ))}
                </select>
              </div>

              {/* Scope Selection */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>Offering Scope *</label>
                <div style={{ display: 'flex', gap: '1rem', marginTop: '0.25rem' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: classSpansMultipleCampuses ? 'not-allowed' : 'pointer', opacity: classSpansMultipleCampuses ? 0.5 : 1 }}>
                    <input
                      id="scope-radio-class-wide"
                      type="radio"
                      name="scope"
                      value="CLASS_WIDE"
                      checked={formScope === 'CLASS_WIDE'}
                      disabled={classSpansMultipleCampuses}
                      onChange={() => setFormScope('CLASS_WIDE')}
                    />
                    <span style={{ fontSize: '0.85rem' }}>Class-Wide (All Arms)</span>
                  </label>

                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer' }}>
                    <input
                      id="scope-radio-arm"
                      type="radio"
                      name="scope"
                      value="ARM"
                      checked={formScope === 'ARM'}
                      onChange={() => setFormScope('ARM')}
                    />
                    <span style={{ fontSize: '0.85rem' }}>Specific Arm</span>
                  </label>
                </div>

                {classSpansMultipleCampuses && (
                  <p style={{ color: '#FCA5A5', fontSize: '0.75rem', marginTop: '0.35rem' }}>
                    ⚠ Class arms span multiple campuses. Offerings must be arm-specific.
                  </p>
                )}
              </div>

              {/* Arm Selector (if Arm Scope) */}
              {formScope === 'ARM' && (
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>Select Arm *</label>
                  <select
                    id="arm-selector"
                    value={formClassArmId}
                    onChange={(e) => setFormClassArmId(e.target.value)}
                    style={{ width: '100%', padding: '0.55rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', outline: 'none' }}
                  >
                    <option value="" style={{ background: '#111827', color: '#FFF' }}>-- Choose an Arm --</option>
                    {targetClassForModal?.arms
                      .filter((a) => selectedCampusId === 'ALL' || a.campusId === selectedCampusId)
                      .map((a) => (
                        <option key={a.id} value={a.id} style={{ background: '#111827', color: '#FFF' }}>
                          {a.name} ({a.campus?.name || a.code})
                        </option>
                      ))}
                  </select>
                </div>
              )}

              {/* Subject */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>Subject *</label>
                <select
                  value={formSubjectId}
                  onChange={(e) => setFormSubjectId(e.target.value)}
                  style={{ width: '100%', padding: '0.55rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', outline: 'none' }}
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id} style={{ background: '#111827', color: '#FFF' }}>{s.name} ({s.code})</option>
                  ))}
                </select>
              </div>

              {/* Subject Group / Track */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>Subject Group / Track (Optional)</label>
                <select
                  value={formSubjectGroupId}
                  onChange={(e) => setFormSubjectGroupId(e.target.value)}
                  style={{ width: '100%', padding: '0.55rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', outline: 'none' }}
                >
                  <option value="" style={{ background: '#111827', color: '#FFF' }}>None (General Curriculum)</option>
                  {subjectGroups
                    .filter((g) => g.status === 'ACTIVE')
                    .map((g) => (
                      <option key={g.id} value={g.id} style={{ background: '#111827', color: '#FFF' }}>{g.name} ({g.code})</option>
                    ))}
                </select>
              </div>

              {/* Offering Type & Periods Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>Offering Type *</label>
                  <select
                    id="offering-type-select"
                    value={formOfferingType}
                    onChange={(e: any) => setFormOfferingType(e.target.value)}
                    style={{ width: '100%', padding: '0.55rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', outline: 'none' }}
                  >
                    <option value="COMPULSORY" style={{ background: '#111827', color: '#FFF' }}>Compulsory (Core)</option>
                    <option value="ELECTIVE" style={{ background: '#111827', color: '#FFF' }}>Elective</option>
                    <option value="REMEDIAL" style={{ background: '#111827', color: '#FFF' }}>Remedial</option>
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>Periods Per Week *</label>
                  <input
                    id="periods-input"
                    type="number"
                    min="1"
                    max="2147483647"
                    value={formPeriodsPerWeek}
                    onChange={(e) => setFormPeriodsPerWeek(e.target.value)}
                    style={{ width: '100%', padding: '0.55rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', outline: 'none' }}
                    required
                  />
                </div>
              </div>

              {/* Notes */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>Notes / Syllabus Remarks (Optional)</label>
                <textarea
                  rows={2}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Additional syllabus or timetable notes (max 500 characters)..."
                  style={{ width: '100%', padding: '0.55rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', outline: 'none' }}
                />
              </div>

              {/* Modal Actions */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
                <button
                  id="cancel-offering-btn"
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="btn-secondary"
                  style={{ padding: '0.55rem 1.15rem' }}
                >
                  Cancel
                </button>
                <button
                  id="submit-offering-btn"
                  type="submit"
                  disabled={formSubmitting}
                  className="btn-primary"
                  style={{ padding: '0.55rem 1.25rem' }}
                >
                  {formSubmitting ? 'Creating...' : 'Create Offering'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* 9. MODAL: EDIT OFFERING */}
      {/* ------------------------------------------------------------- */}
      {isEditModalOpen && selectedOffering && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0, 0, 0, 0.75)', backdropFilter: 'blur(8px)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '540px', padding: '1.75rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Edit2 size={20} color="var(--gold-glow)" />
                <h3 style={{ fontSize: '1.2rem', fontWeight: 800 }}>Edit Subject Offering</h3>
              </div>
              <button onClick={() => setIsEditModalOpen(false)} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            {/* Read-Only Anchor Context */}
            <div style={{ background: 'rgba(255, 255, 255, 0.04)', padding: '0.85rem', borderRadius: '8px', fontSize: '0.85rem' }}>
              <div style={{ fontWeight: 700 }}>{selectedOffering.subject?.name} ({selectedOffering.subject?.code})</div>
              <div style={{ color: 'var(--text-secondary)', marginTop: '2px' }}>
                {selectedOffering.class?.name} &bull; {selectedOffering.classArmId ? `Arm: ${selectedOffering.classArm?.name}` : 'Class-Wide'}
              </div>
            </div>

            {formError && (
              <div style={{ background: 'var(--danger-bg)', border: '1px solid var(--danger)', color: '#FCA5A5', padding: '0.75rem 1rem', borderRadius: '8px', fontSize: '0.85rem' }}>
                {formError}
              </div>
            )}

            <form onSubmit={handleUpdateOffering} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>Offering Type</label>
                <select
                  value={formOfferingType}
                  onChange={(e: any) => setFormOfferingType(e.target.value)}
                  style={{ width: '100%', padding: '0.55rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', outline: 'none' }}
                >
                  <option value="COMPULSORY" style={{ background: '#111827', color: '#FFF' }}>Compulsory</option>
                  <option value="ELECTIVE" style={{ background: '#111827', color: '#FFF' }}>Elective</option>
                  <option value="REMEDIAL" style={{ background: '#111827', color: '#FFF' }}>Remedial</option>
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>Periods Per Week</label>
                <input
                  type="number"
                  min="1"
                  max="2147483647"
                  value={formPeriodsPerWeek}
                  onChange={(e) => setFormPeriodsPerWeek(e.target.value)}
                  style={{ width: '100%', padding: '0.55rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', outline: 'none' }}
                  required
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>Subject Group / Track</label>
                <select
                  value={formSubjectGroupId}
                  onChange={(e) => setFormSubjectGroupId(e.target.value)}
                  style={{ width: '100%', padding: '0.55rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', outline: 'none' }}
                >
                  <option value="" style={{ background: '#111827', color: '#FFF' }}>None (General)</option>
                  {subjectGroups
                    .filter((g) => g.status === 'ACTIVE')
                    .map((g) => (
                      <option key={g.id} value={g.id} style={{ background: '#111827', color: '#FFF' }}>{g.name} ({g.code})</option>
                    ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>Notes</label>
                <textarea
                  rows={2}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  style={{ width: '100%', padding: '0.55rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', outline: 'none' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
                <button type="button" onClick={() => setIsEditModalOpen(false)} className="btn-secondary" style={{ padding: '0.55rem 1.15rem' }}>
                  Cancel
                </button>
                <button type="submit" disabled={formSubmitting} className="btn-primary" style={{ padding: '0.55rem 1.25rem' }}>
                  {formSubmitting ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* 10. MODAL: OFFERING DETAILS */}
      {/* ------------------------------------------------------------- */}
      {isDetailModalOpen && selectedOffering && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0, 0, 0, 0.75)', backdropFilter: 'blur(8px)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '520px', padding: '1.75rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Eye size={20} color="var(--gold-glow)" />
                <h3 style={{ fontSize: '1.2rem', fontWeight: 800 }}>Offering Details</h3>
              </div>
              <button onClick={() => setIsDetailModalOpen(false)} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', fontSize: '0.88rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.5rem' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Subject:</span>
                <span style={{ fontWeight: 700 }}>{selectedOffering.subject?.name} ({selectedOffering.subject?.code})</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.5rem' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Class:</span>
                <span style={{ fontWeight: 600 }}>{selectedOffering.class?.name}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.5rem' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Scope:</span>
                <span style={{ fontWeight: 600, color: selectedOffering.classArmId ? '#5EEAD4' : '#FDE68A' }}>
                  {selectedOffering.classArmId ? `Arm: ${selectedOffering.classArm?.name}` : 'All Arms (Class-Wide)'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.5rem' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Offering Type:</span>
                <span style={{ fontWeight: 700 }}>{selectedOffering.offeringType}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.5rem' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Weekly Workload:</span>
                <span style={{ fontWeight: 700 }}>{selectedOffering.periodsPerWeek} periods/week</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.5rem' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Subject Group / Track:</span>
                <span style={{ fontWeight: 600 }}>{selectedOffering.subjectGroup?.name || 'None'}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.5rem' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Lifecycle Status:</span>
                <span style={{ fontWeight: 700, color: selectedOffering.status === 'ACTIVE' ? '#34D399' : '#94A3B8' }}>
                  {selectedOffering.status}
                </span>
              </div>
              {selectedOffering.notes && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.5rem' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Notes:</span>
                  <p style={{ fontStyle: 'italic', color: 'var(--text-primary)' }}>{selectedOffering.notes}</p>
                </div>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
              <button onClick={() => setIsDetailModalOpen(false)} className="btn-secondary" style={{ padding: '0.55rem 1.25rem' }}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* 11. MODAL: CREATE / EDIT SUBJECT GROUP */}
      {/* ------------------------------------------------------------- */}
      {isGroupModalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0, 0, 0, 0.75)', backdropFilter: 'blur(8px)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '480px', padding: '1.75rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Tag size={20} color="var(--gold-glow)" />
                <h3 style={{ fontSize: '1.2rem', fontWeight: 800 }}>{selectedGroup ? 'Edit Subject Group' : 'New Subject Group'}</h3>
              </div>
              <button onClick={() => setIsGroupModalOpen(false)} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            {groupError && (
              <div style={{ background: 'var(--danger-bg)', border: '1px solid var(--danger)', color: '#FCA5A5', padding: '0.75rem 1rem', borderRadius: '8px', fontSize: '0.85rem' }}>
                {groupError}
              </div>
            )}

            <form onSubmit={handleSaveSubjectGroup} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>Group Name *</label>
                <input
                  type="text"
                  placeholder="e.g. Science Track, Arts Division"
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  style={{ width: '100%', padding: '0.55rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', outline: 'none' }}
                  required
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>Group Code *</label>
                <input
                  type="text"
                  placeholder="e.g. SCI, ART, COMM"
                  value={groupCode}
                  onChange={(e) => setGroupCode(e.target.value.toUpperCase())}
                  style={{ width: '100%', padding: '0.55rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', outline: 'none' }}
                  required
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>Description (Optional)</label>
                <textarea
                  rows={2}
                  placeholder="Brief description of this curriculum stream..."
                  value={groupDescription}
                  onChange={(e) => setGroupDescription(e.target.value)}
                  style={{ width: '100%', padding: '0.55rem', background: 'var(--bg-input)', border: '1px solid var(--border-subtle)', borderRadius: '8px', color: 'var(--text-primary)', outline: 'none' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
                <button type="button" onClick={() => setIsGroupModalOpen(false)} className="btn-secondary" style={{ padding: '0.55rem 1.15rem' }}>
                  Cancel
                </button>
                <button id="submit-group-btn" type="submit" disabled={groupSubmitting} className="btn-primary" style={{ padding: '0.55rem 1.25rem' }}>
                  {groupSubmitting ? 'Saving...' : selectedGroup ? 'Update Group' : 'Create Group'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------- */}
      {/* 12. MODAL: CONFIRM ARCHIVE SUBJECT GROUP */}
      {/* ------------------------------------------------------------- */}
      {isConfirmArchiveOpen && selectedGroup && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0, 0, 0, 0.75)', backdropFilter: 'blur(8px)', zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '440px', padding: '1.75rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#F87171' }}>
              <Archive size={22} />
              <h3 style={{ fontSize: '1.15rem', fontWeight: 800 }}>Archive Subject Group</h3>
            </div>

            <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Are you sure you want to archive <strong style={{ color: 'var(--text-primary)' }}>{selectedGroup.name}</strong>?
              Existing offerings referencing this group will retain their association, but no new offerings can select it. Physical deletion is strictly prohibited.
            </p>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
              <button onClick={() => setIsConfirmArchiveOpen(false)} className="btn-secondary" style={{ padding: '0.55rem 1.15rem' }}>
                Cancel
              </button>
              <button
                onClick={handleArchiveGroup}
                className="btn-secondary"
                style={{ padding: '0.55rem 1.15rem', background: 'rgba(239, 68, 68, 0.15)', color: '#F87171', borderColor: 'var(--danger)' }}
              >
                Archive Group
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

export default function ClassCurriculumPage() {
  return (
    <Suspense fallback={<div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>Loading Class Curriculum...</div>}>
      <ClassCurriculumContent />
    </Suspense>
  );
}
