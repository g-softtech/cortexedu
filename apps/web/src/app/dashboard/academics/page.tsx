'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth, TenantWorkspace } from '@/context/auth-context';
import { ReadOnlyGuard } from '@/components/read-only-guard';
import { useDashboard } from '@/context/dashboard-context';
import { apiFetch } from '@/lib/api-client';
import { filterAcademicClassesAndArms, filterAcademicYearsAndTerms, getArmCardContextPresentation } from '@/lib/academics-filter';
import {
  Calendar,
  Layers,
  Building2,
  School,
  MapPin,
  Plus,
  CheckCircle2,
  AlertCircle,
  ArrowLeft,
  Star,
  Users,
  Clock,
  Sparkles,
  BookOpen,
  Edit,
  ShieldCheck,
  ShieldAlert,
  Trash2,
  UserPlus,
  UserCheck,
  Crown,
  Info,
  ExternalLink,
  X,
} from 'lucide-react';

type TabType = 'years-terms' | 'classes-arms' | 'campuses';

export default function AcademicsPage() {
  const { user, workspaces, activeWorkspace, isLoading, isAuthenticated } = useAuth();
  const { selectedCampus, setSelectedCampus } = useDashboard();
  const router = useRouter();

  const [activeTab, setActiveTab] = useState<TabType>('years-terms');
  const [selectedSchoolId, setSelectedSchoolId] = useState<string>('');

  // Data states
  const [years, setYears] = useState<any[]>([]);
  const [classes, setClasses] = useState<any[]>([]);
  const [campuses, setCampuses] = useState<any[]>([]);
  const [loadingData, setLoadingData] = useState<boolean>(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Modals
  const [isYearModalOpen, setIsYearModalOpen] = useState(false);
  const [yearName, setYearName] = useState('');
  const [yearCode, setYearCode] = useState('');
  const [yearStart, setYearStart] = useState('');
  const [yearEnd, setYearEnd] = useState('');
  const [yearIsCurrent, setYearIsCurrent] = useState(false);

  const [isTermModalOpen, setIsTermModalOpen] = useState(false);
  const [termYearId, setTermYearId] = useState('');
  const [termName, setTermName] = useState('');
  const [termCode, setTermCode] = useState('');
  const [termStart, setTermStart] = useState('');
  const [termEnd, setTermEnd] = useState('');

  const [isClassModalOpen, setIsClassModalOpen] = useState(false);
  const [className, setClassName] = useState('');
  const [classCode, setClassCode] = useState('');

  const [isArmModalOpen, setIsArmModalOpen] = useState(false);
  const [armClassId, setArmClassId] = useState('');
  const [armName, setArmName] = useState('');
  const [armCode, setArmCode] = useState('');
  const [armCapacity, setArmCapacity] = useState('35');
  const [armCampusId, setArmCampusId] = useState('');

  const [isCampusModalOpen, setIsCampusModalOpen] = useState(false);
  const [campusName, setCampusName] = useState('');
  const [campusCode, setCampusCode] = useState('');
  const [campusStatus, setCampusStatus] = useState<'ACTIVE' | 'INACTIVE' | 'ARCHIVED'>('ACTIVE');

  // Campus Detail Modal State
  const [isCampusDetailOpen, setIsCampusDetailOpen] = useState(false);
  const [activeDetailCampus, setActiveDetailCampus] = useState<any>(null);
  const [campusDetailLoading, setCampusDetailLoading] = useState(false);
  const [campusDetailError, setCampusDetailError] = useState<string | null>(null);

  // Campus Edit Modal State
  const [isEditCampusModalOpen, setIsEditCampusModalOpen] = useState(false);
  const [editCampusId, setEditCampusId] = useState('');
  const [editCampusName, setEditCampusName] = useState('');
  const [editCampusCode, setEditCampusCode] = useState('');
  const [editCampusStatus, setEditCampusStatus] = useState<'ACTIVE' | 'INACTIVE' | 'ARCHIVED'>('ACTIVE');

  // Campus Access Management Modal State
  const [isCampusAccessModalOpen, setIsCampusAccessModalOpen] = useState(false);
  const [accessCampus, setAccessCampus] = useState<any>(null);
  const [campusEligibleUsers, setCampusEligibleUsers] = useState<any[]>([]);
  const [accessUsersLoading, setAccessUsersLoading] = useState(false);
  const [selectedAssignUserId, setSelectedAssignUserId] = useState('');
  const [selectedAssignRole, setSelectedAssignRole] = useState<'CAMPUS_ADMIN' | 'STAFF'>('CAMPUS_ADMIN');
  const [accessModalError, setAccessModalError] = useState<string | null>(null);

  // Class Roster Modal State (Step 5B)
  const [isRosterModalOpen, setIsRosterModalOpen] = useState(false);
  const [rosterClassId, setRosterClassId] = useState('');
  const [rosterClassName, setRosterClassName] = useState('');
  const [rosterArmId, setRosterArmId] = useState('');
  const [rosterArmName, setRosterArmName] = useState('');
  const [rosterYearId, setRosterYearId] = useState('');
  const [rosterSearch, setRosterSearch] = useState('');
  const [rosterData, setRosterData] = useState<{ items: any[]; total: number; page: number; pageSize: number }>({ items: [], total: 0, page: 1, pageSize: 10 });
  const [rosterLoading, setRosterLoading] = useState(false);
  const [rosterError, setRosterError] = useState<string | null>(null);

  // Selected Academic Context for Class & Arm exploration
  const [selectedContextYearId, setSelectedContextYearId] = useState<string>('');
  const [showInactiveClasses, setShowInactiveClasses] = useState<boolean>(false);

  // Edit / Archive / Delete State for Academic Years & Terms
  const [showInactiveSessions, setShowInactiveSessions] = useState<boolean>(false);
  const [editingYear, setEditingYear] = useState<any | null>(null);
  const [editYearName, setEditYearName] = useState('');
  const [editYearCode, setEditYearCode] = useState('');
  const [editYearStart, setEditYearStart] = useState('');
  const [editYearEnd, setEditYearEnd] = useState('');
  const [editYearStatus, setEditYearStatus] = useState<'ACTIVE' | 'INACTIVE' | 'ARCHIVED'>('ACTIVE');

  const [editingTerm, setEditingTerm] = useState<any | null>(null);
  const [editTermName, setEditTermName] = useState('');
  const [editTermCode, setEditTermCode] = useState('');
  const [editTermStart, setEditTermStart] = useState('');
  const [editTermEnd, setEditTermEnd] = useState('');
  const [editTermStatus, setEditTermStatus] = useState<'ACTIVE' | 'INACTIVE' | 'ARCHIVED'>('ACTIVE');

  const [archiveTarget, setArchiveTarget] = useState<{
    type: 'YEAR' | 'TERM';
    id: string;
    name: string;
    nextStatus: 'ARCHIVED' | 'ACTIVE';
  } | null>(null);

  // Edit / Archive / Delete State for Classes & Arms
  const [editingClass, setEditingClass] = useState<any | null>(null);
  const [editClassName, setEditClassName] = useState('');
  const [editClassCode, setEditClassCode] = useState('');
  const [editClassOrder, setEditClassOrder] = useState('0');
  const [editClassStatus, setEditClassStatus] = useState<'ACTIVE' | 'INACTIVE' | 'ARCHIVED'>('ACTIVE');

  const [editingArm, setEditingArm] = useState<any | null>(null);
  const [editArmName, setEditArmName] = useState('');
  const [editArmCode, setEditArmCode] = useState('');
  const [editArmCapacity, setEditArmCapacity] = useState('35');
  const [editArmCampusId, setEditArmCampusId] = useState('');
  const [editArmStatus, setEditArmStatus] = useState<'ACTIVE' | 'INACTIVE' | 'ARCHIVED'>('ACTIVE');

  const [deleteTarget, setDeleteTarget] = useState<{ type: 'CLASS' | 'ARM' | 'YEAR' | 'TERM'; id: string; name: string; code: string } | null>(null);

  const filteredYears = React.useMemo(
    () => filterAcademicYearsAndTerms(years, showInactiveSessions),
    [years, showInactiveSessions]
  );

  // Active Campus scope from dashboard context
  const activeCampus = React.useMemo(() => {
    if (!selectedCampus || selectedCampus === 'ALL') return null;
    return campuses.find((cmp: any) => cmp.code === selectedCampus || cmp.id === selectedCampus) || null;
  }, [selectedCampus, campuses]);

  // Classes filtered by selected Campus scope and inactive/archived visibility
  const filteredClasses = React.useMemo(
    () => filterAcademicClassesAndArms(classes, selectedCampus, activeCampus, showInactiveClasses),
    [classes, selectedCampus, activeCampus, showInactiveClasses]
  );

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

  // Set default selected school
  useEffect(() => {
    if (!selectedSchoolId) {
      if (activeWorkspace?.schoolId) {
        setSelectedSchoolId(activeWorkspace.schoolId);
      } else if (availableSchools.length > 0) {
        setSelectedSchoolId(availableSchools[0].id);
      }
    }
  }, [activeWorkspace, availableSchools, selectedSchoolId]);

  // Load data for selected school
  const loadAcademicsData = useCallback(async () => {
    if (!selectedSchoolId) return;
    setLoadingData(true);
    setError(null);

    try {
      const [yearsRes, classesRes, campusesRes] = await Promise.all([
        apiFetch<any[]>(`api/v1/academics/years?schoolId=${selectedSchoolId}`),
        apiFetch<any[]>(`api/v1/academics/classes?schoolId=${selectedSchoolId}`),
        apiFetch<any[]>(`api/v1/academics/campuses?schoolId=${selectedSchoolId}`),
      ]);

      const yrs = yearsRes.data || [];
      setYears(yrs);
      setClasses(classesRes.data || []);
      setCampuses(campusesRes.data || []);

      const cur = yrs.find((y: any) => y.isCurrent) || yrs[0];
      if (cur) {
        setSelectedContextYearId(prev => (yrs.some((y: any) => y.id === prev) ? prev : cur.id));
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load academic data');
    } finally {
      setLoadingData(false);
    }
  }, [selectedSchoolId]);

  useEffect(() => {
    if (selectedSchoolId) {
      loadAcademicsData();
    }
  }, [selectedSchoolId, loadAcademicsData]);

  // Load Class & Arm Roster
  const loadClassRoster = useCallback(async (classId: string, armId?: string, yearId?: string, search?: string, pageNum = 1, campusId?: string) => {
    if (!selectedSchoolId || !classId) return;
    setRosterLoading(true);
    setRosterError(null);
    try {
      let url = `/api/v1/academics/classes/${classId}/roster?schoolId=${selectedSchoolId}&page=${pageNum}&pageSize=10`;
      if (armId) url += `&classArmId=${armId}`;
      if (yearId) url += `&academicYearId=${yearId}`;
      if (campusId) url += `&campusId=${campusId}`;
      if (search) url += `&search=${encodeURIComponent(search)}`;
      const res = await apiFetch<any>(url);
      if (res.success) {
        setRosterData(res.data);
      }
    } catch (err: any) {
      setRosterError(err.message || 'Failed to load class roster');
    } finally {
      setRosterLoading(false);
    }
  }, [selectedSchoolId]);

  const openClassRoster = (c: any, arm?: any) => {
    setRosterClassId(c.id);
    setRosterClassName(c.name);
    setRosterArmId(arm ? arm.id : '');
    setRosterArmName(arm ? arm.name : '');
    setRosterSearch('');
    const targetYearId = selectedContextYearId || (years.find((y: any) => y.isCurrent)?.id) || (years[0]?.id || '');
    setRosterYearId(targetYearId);
    setIsRosterModalOpen(true);
    const targetCampusId = arm?.campusId || (activeCampus ? activeCampus.id : undefined);
    loadClassRoster(c.id, arm ? arm.id : undefined, targetYearId, '', 1, targetCampusId);
  };

  const showToast = (msg: string) => {
    setMessage(msg);
    setTimeout(() => setMessage(null), 4000);
  };

  // Actions
  const handleCreateYear = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    if (!yearName.trim()) {
      setModalError('Session Name is required');
      return;
    }
    if (!yearCode.trim()) {
      setModalError('Session Code is required');
      return;
    }
    if (!yearStart || !yearEnd) {
      setModalError('Start Date and End Date are required');
      return;
    }
    if (new Date(yearEnd) <= new Date(yearStart)) {
      setModalError('End Date must be strictly after Start Date');
      return;
    }
    try {
      setIsSubmitting(true);
      await apiFetch(`api/v1/academics/years?schoolId=${selectedSchoolId}`, {
        method: 'POST',
        body: JSON.stringify({
          name: yearName.trim(),
          code: yearCode.trim(),
          startDate: new Date(yearStart).toISOString(),
          endDate: new Date(yearEnd).toISOString(),
          isCurrent: yearIsCurrent,
        }),
      });
      setIsYearModalOpen(false);
      setModalError(null);
      setYearName('');
      setYearCode('');
      setYearStart('');
      setYearEnd('');
      showToast('Academic Year created successfully!');
      await loadAcademicsData();
      if (yearIsCurrent && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('schoolos:academic-context-updated'));
      }
    } catch (err: any) {
      setModalError(err.message || 'Failed to create academic session');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSetCurrentYear = async (id: string) => {
    try {
      await apiFetch(`api/v1/academics/years/${id}/set-current?schoolId=${selectedSchoolId}`, {
        method: 'POST',
      });
      showToast('Current Academic Session updated!');
      await loadAcademicsData();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('schoolos:academic-context-updated'));
      }
    } catch (err: any) {
      setError(err.message || 'Failed to update current academic session');
    }
  };

  const handleCreateTerm = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    if (!termYearId) {
      setModalError('Academic session is required');
      return;
    }
    if (!termName.trim()) {
      setModalError('Term Name is required');
      return;
    }
    if (!termCode.trim()) {
      setModalError('Term Code is required');
      return;
    }
    if (!termStart || !termEnd) {
      setModalError('Start Date and End Date are required');
      return;
    }
    if (new Date(termEnd) <= new Date(termStart)) {
      setModalError('End Date must be strictly after Start Date');
      return;
    }
    try {
      setIsSubmitting(true);
      await apiFetch(`api/v1/academics/terms?schoolId=${selectedSchoolId}`, {
        method: 'POST',
        body: JSON.stringify({
          academicYearId: termYearId,
          name: termName.trim(),
          code: termCode.trim(),
          startDate: new Date(termStart).toISOString(),
          endDate: new Date(termEnd).toISOString(),
          isCurrent: false,
        }),
      });
      setIsTermModalOpen(false);
      setModalError(null);
      setTermName('');
      setTermCode('');
      setTermStart('');
      setTermEnd('');
      showToast('Term created successfully!');
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('schoolos:academic-context-updated'));
      }
      loadAcademicsData();
    } catch (err: any) {
      setModalError(err.message || 'Failed to create academic term');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSetCurrentTerm = async (id: string) => {
    try {
      await apiFetch(`api/v1/academics/terms/${id}/set-current?schoolId=${selectedSchoolId}`, {
        method: 'POST',
      });
      showToast('Current Academic Term updated!');
      await loadAcademicsData();
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('schoolos:academic-context-updated'));
      }
    } catch (err: any) {
      setError(err.message || 'Failed to update current academic term');
    }
  };

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    if (!className.trim()) {
      setModalError('Class Name is required');
      return;
    }
    if (!classCode.trim()) {
      setModalError('Class Code is required');
      return;
    }
    try {
      setIsSubmitting(true);
      await apiFetch(`api/v1/academics/classes?schoolId=${selectedSchoolId}`, {
        method: 'POST',
        body: JSON.stringify({
          name: className.trim(),
          code: classCode.trim(),
          displayOrder: classes.length + 1,
        }),
      });
      setIsClassModalOpen(false);
      setModalError(null);
      setClassName('');
      setClassCode('');
      showToast('Class created successfully!');
      loadAcademicsData();
    } catch (err: any) {
      setModalError(err.message || 'Failed to create academic class');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateArm = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    if (!armName.trim()) {
      setModalError('Arm Name is required');
      return;
    }
    if (!armCode.trim()) {
      setModalError('Arm Code is required');
      return;
    }
    const capNum = parseInt(armCapacity, 10);
    if (isNaN(capNum) || capNum <= 0) {
      setModalError('Capacity must be a positive integer');
      return;
    }
    try {
      setIsSubmitting(true);
      await apiFetch(`api/v1/academics/classes/${armClassId}/arms?schoolId=${selectedSchoolId}`, {
        method: 'POST',
        body: JSON.stringify({
          name: armName.trim(),
          code: armCode.trim(),
          capacity: capNum || 35,
          campusId: armCampusId || undefined,
        }),
      });
      setIsArmModalOpen(false);
      setModalError(null);
      setArmName('');
      setArmCode('');
      setArmCapacity('35');
      setArmCampusId('');
      showToast('Class Arm created successfully!');
      loadAcademicsData();
    } catch (err: any) {
      setModalError(err.message || 'Failed to create class stream (arm)');
    } finally {
      setIsSubmitting(false);
    }
  };

  const openEditClassModal = (c: any) => {
    setModalError(null);
    setEditingClass(c);
    setEditClassName(c.name || '');
    setEditClassCode(c.code || '');
    setEditClassOrder(String(c.displayOrder ?? 0));
    setEditClassStatus(c.status || 'ACTIVE');
  };

  const handleUpdateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingClass) return;
    setModalError(null);
    if (!editClassName.trim() || !editClassCode.trim()) {
      setModalError('Class Name and Code are required');
      return;
    }
    try {
      setIsSubmitting(true);
      await apiFetch(`api/v1/academics/classes/${editingClass.id}?schoolId=${selectedSchoolId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editClassName.trim(),
          code: editClassCode.trim(),
          displayOrder: parseInt(editClassOrder, 10) || 0,
          status: editClassStatus,
        }),
      });
      setEditingClass(null);
      showToast('Class updated successfully!');
      loadAcademicsData();
    } catch (err: any) {
      setModalError(err.message || 'Failed to update class');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSetClassStatus = async (c: any, nextStatus: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED') => {
    try {
      await apiFetch(`api/v1/academics/classes/${c.id}?schoolId=${selectedSchoolId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      showToast(`Class '${c.name}' marked ${nextStatus}.`);
      loadAcademicsData();
    } catch (err: any) {
      showToast(err.message || 'Failed to update class status');
    }
  };

  const openEditArmModal = (a: any, parentClass: any) => {
    setModalError(null);
    setEditingArm({ ...a, parentClassName: parentClass?.name });
    setEditArmName(a.name || '');
    setEditArmCode(a.code || '');
    setEditArmCapacity(a.capacity ? String(a.capacity) : '35');
    setEditArmCampusId(a.campusId || '');
    setEditArmStatus(a.status || 'ACTIVE');
  };

  const handleUpdateArm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingArm) return;
    setModalError(null);
    if (!editArmName.trim() || !editArmCode.trim()) {
      setModalError('Arm Name and Code are required');
      return;
    }
    const capNum = parseInt(editArmCapacity, 10);
    if (isNaN(capNum) || capNum <= 0) {
      setModalError('Capacity must be a positive integer');
      return;
    }
    try {
      setIsSubmitting(true);
      await apiFetch(`api/v1/academics/arms/${editingArm.id}?schoolId=${selectedSchoolId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editArmName.trim(),
          code: editArmCode.trim(),
          capacity: capNum,
          campusId: editArmCampusId || null,
          status: editArmStatus,
        }),
      });
      setEditingArm(null);
      showToast('Class Arm updated successfully!');
      loadAcademicsData();
    } catch (err: any) {
      setModalError(err.message || 'Failed to update class arm');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSetArmStatus = async (a: any, nextStatus: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED') => {
    try {
      await apiFetch(`api/v1/academics/arms/${a.id}?schoolId=${selectedSchoolId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      showToast(`Arm '${a.name}' marked ${nextStatus}.`);
      loadAcademicsData();
    } catch (err: any) {
      showToast(err.message || 'Failed to update arm status');
    }
  };

  const toDateInputValue = (value?: string | Date | null) => {
    if (!value) return '';
    const d = new Date(value);
    if (isNaN(d.getTime())) return '';
    return d.toISOString().slice(0, 10);
  };

  const openEditYearModal = (y: any) => {
    setModalError(null);
    setEditingYear(y);
    setEditYearName(y.name || '');
    setEditYearCode(y.code || '');
    setEditYearStart(toDateInputValue(y.startDate));
    setEditYearEnd(toDateInputValue(y.endDate));
    setEditYearStatus(y.status || 'ACTIVE');
  };

  const handleUpdateYear = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingYear) return;
    setModalError(null);
    if (!editYearName.trim() || !editYearCode.trim() || !editYearStart || !editYearEnd) {
      setModalError('Session Name, Code, Start Date, and End Date are required');
      return;
    }
    if (new Date(editYearStart) >= new Date(editYearEnd)) {
      setModalError('Start date must be before end date');
      return;
    }
    try {
      setIsSubmitting(true);
      await apiFetch(`api/v1/academics/years/${editingYear.id}?schoolId=${selectedSchoolId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editYearName.trim(),
          code: editYearCode.trim(),
          startDate: editYearStart,
          endDate: editYearEnd,
          status: editYearStatus,
        }),
      });
      setEditingYear(null);
      showToast('Academic Session updated successfully!');
      loadAcademicsData();
    } catch (err: any) {
      setModalError(err.message || 'Failed to update academic session');
    } finally {
      setIsSubmitting(false);
    }
  };

  const openEditTermModal = (t: any, parentYear: any) => {
    setModalError(null);
    setEditingTerm({ ...t, parentYearStatus: parentYear?.status || 'ACTIVE', parentYearName: parentYear?.name });
    setEditTermName(t.name || '');
    setEditTermCode(t.code || '');
    setEditTermStart(toDateInputValue(t.startDate));
    setEditTermEnd(toDateInputValue(t.endDate));
    setEditTermStatus(t.status || 'ACTIVE');
  };

  const handleUpdateTerm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTerm) return;
    setModalError(null);
    if (!editTermName.trim() || !editTermCode.trim() || !editTermStart || !editTermEnd) {
      setModalError('Term Name, Code, Start Date, and End Date are required');
      return;
    }
    if (new Date(editTermStart) >= new Date(editTermEnd)) {
      setModalError('Start date must be before end date');
      return;
    }
    try {
      setIsSubmitting(true);
      await apiFetch(`api/v1/academics/terms/${editingTerm.id}?schoolId=${selectedSchoolId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editTermName.trim(),
          code: editTermCode.trim(),
          startDate: editTermStart,
          endDate: editTermEnd,
          status: editTermStatus,
        }),
      });
      setEditingTerm(null);
      showToast('Academic Term updated successfully!');
      loadAcademicsData();
    } catch (err: any) {
      setModalError(err.message || 'Failed to update academic term');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmArchive = async () => {
    if (!archiveTarget) return;
    setModalError(null);
    try {
      setIsSubmitting(true);
      const endpoint =
        archiveTarget.type === 'YEAR'
          ? `api/v1/academics/years/${archiveTarget.id}?schoolId=${selectedSchoolId}`
          : `api/v1/academics/terms/${archiveTarget.id}?schoolId=${selectedSchoolId}`;
      await apiFetch(endpoint, {
        method: 'PATCH',
        body: JSON.stringify({ status: archiveTarget.nextStatus }),
      });
      const label = archiveTarget.type === 'YEAR' ? 'Academic Session' : 'Academic Term';
      const targetName = archiveTarget.name;
      const nextStatus = archiveTarget.nextStatus;
      setArchiveTarget(null);
      showToast(`${label} '${targetName}' marked ${nextStatus}.`);
      loadAcademicsData();
    } catch (err: any) {
      setModalError(err.message || 'Failed to update status.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setModalError(null);
    try {
      setIsSubmitting(true);
      const endpoint =
        deleteTarget.type === 'CLASS'
          ? `api/v1/academics/classes/${deleteTarget.id}?schoolId=${selectedSchoolId}`
          : deleteTarget.type === 'ARM'
            ? `api/v1/academics/arms/${deleteTarget.id}?schoolId=${selectedSchoolId}`
            : deleteTarget.type === 'YEAR'
              ? `api/v1/academics/years/${deleteTarget.id}?schoolId=${selectedSchoolId}`
              : `api/v1/academics/terms/${deleteTarget.id}?schoolId=${selectedSchoolId}`;
      await apiFetch(endpoint, { method: 'DELETE' });
      const deletedName = deleteTarget.name;
      setDeleteTarget(null);
      showToast(`Deleted '${deletedName}' permanently.`);
      loadAcademicsData();
    } catch (err: any) {
      setModalError(err.message || 'Deletion blocked due to existing dependencies.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateCampus = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    if (!campusName.trim()) {
      setModalError('Campus Name is required');
      return;
    }
    if (!campusCode.trim()) {
      setModalError('Campus Code is required');
      return;
    }
    try {
      setIsSubmitting(true);
      await apiFetch(`api/v1/academics/campuses?schoolId=${selectedSchoolId}`, {
        method: 'POST',
        body: JSON.stringify({
          name: campusName.trim(),
          code: campusCode.trim().toUpperCase(),
          status: campusStatus,
        }),
      });
      setIsCampusModalOpen(false);
      setModalError(null);
      setCampusName('');
      setCampusCode('');
      setCampusStatus('ACTIVE');
      showToast('Campus created successfully!');
      loadAcademicsData();
    } catch (err: any) {
      setModalError(err.message || 'Failed to create campus');
    } finally {
      setIsSubmitting(false);
    }
  };

  const openCampusDetail = async (camp: any) => {
    setActiveDetailCampus(camp);
    setIsCampusDetailOpen(true);
    setCampusDetailLoading(true);
    setCampusDetailError(null);
    try {
      const res = await apiFetch<any>(`api/v1/academics/campuses/${camp.id}?schoolId=${selectedSchoolId}`);
      if (res.success && res.data) {
        setActiveDetailCampus(res.data);
      }
    } catch (err: any) {
      setCampusDetailError(err.message || 'Failed to load campus details');
    } finally {
      setCampusDetailLoading(false);
    }
  };

  const openEditCampusModal = (camp: any) => {
    setModalError(null);
    setEditCampusId(camp.id);
    setEditCampusName(camp.name || '');
    setEditCampusCode(camp.code || '');
    setEditCampusStatus(camp.status || 'ACTIVE');
    setIsEditCampusModalOpen(true);
  };

  const handleUpdateCampus = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    if (!editCampusName.trim()) {
      setModalError('Campus Name is required');
      return;
    }
    if (!editCampusCode.trim()) {
      setModalError('Campus Code is required');
      return;
    }
    try {
      setIsSubmitting(true);
      const res = await apiFetch<any>(`api/v1/academics/campuses/${editCampusId}?schoolId=${selectedSchoolId}`, {
        method: 'PUT',
        body: JSON.stringify({
          name: editCampusName.trim(),
          code: editCampusCode.trim().toUpperCase(),
          status: editCampusStatus,
        }),
      });
      setIsEditCampusModalOpen(false);
      setModalError(null);
      showToast('Campus updated successfully!');
      await loadAcademicsData();
      if (isCampusDetailOpen && activeDetailCampus?.id === editCampusId) {
        setActiveDetailCampus((prev: any) => ({
          ...prev,
          name: res.data?.name || editCampusName.trim(),
          code: res.data?.code || editCampusCode.trim().toUpperCase(),
          status: res.data?.status || editCampusStatus,
        }));
      }
    } catch (err: any) {
      setModalError(err.message || 'Failed to update campus');
    } finally {
      setIsSubmitting(false);
    }
  };

  const loadCampusEligibleUsers = async (campusId: string) => {
    setAccessUsersLoading(true);
    setAccessModalError(null);
    try {
      const res = await apiFetch<any[]>(`api/v1/academics/campuses/${campusId}/users?schoolId=${selectedSchoolId}`);
      if (res.success && res.data) {
        setCampusEligibleUsers(res.data);
      }
    } catch (err: any) {
      setAccessModalError(err.message || 'Failed to load eligible users');
    } finally {
      setAccessUsersLoading(false);
    }
  };

  const openCampusAccessModal = (camp: any) => {
    setAccessCampus(camp);
    setIsCampusAccessModalOpen(true);
    setAccessModalError(null);
    setSelectedAssignUserId('');
    loadCampusEligibleUsers(camp.id);
  };

  const handleAssignCampusUser = async () => {
    if (!selectedAssignUserId || !accessCampus) return;
    const targetUser = campusEligibleUsers.find(u => (u.userId || u.id) === selectedAssignUserId);
    if (targetUser && (
      targetUser.isCentralAdmin ||
      targetUser.isSchoolWide ||
      targetUser.roleCodes?.includes('SCHOOL_ADMIN') ||
      targetUser.roleCodes?.includes('TENANT_ADMIN') ||
      targetUser.roleCodes?.includes('SUPER_ADMIN') ||
      targetUser.roles?.some((r: string) => /admin/i.test(r) || /school/i.test(r) || /tenant/i.test(r)) ||
      targetUser.platformRole === 'SUPER_ADMIN'
    )) {
      setAccessModalError('Central administrators with school-wide authority are protected and cannot be assigned to a campus scope.');
      return;
    }
    setAccessModalError(null);
    try {
      setIsSubmitting(true);
      await apiFetch(`api/v1/academics/campuses/${accessCampus.id}/users?schoolId=${selectedSchoolId}`, {
        method: 'POST',
        body: JSON.stringify({
          userId: selectedAssignUserId,
          roleCode: selectedAssignRole,
        }),
      });
      showToast(
        selectedAssignRole === 'CAMPUS_ADMIN'
          ? 'Campus Administrator successfully appointed!'
          : 'Staff operational access assigned to campus successfully!'
      );
      setSelectedAssignUserId('');
      await loadCampusEligibleUsers(accessCampus.id);
      await loadAcademicsData();
      if (isCampusDetailOpen && activeDetailCampus?.id === accessCampus.id) {
        openCampusDetail(accessCampus);
      }
    } catch (err: any) {
      setAccessModalError(err.message || 'Failed to assign user to campus');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRevokeCampusUser = async (userId: string) => {
    if (!accessCampus) return;
    setAccessModalError(null);
    try {
      setIsSubmitting(true);
      await apiFetch(`api/v1/academics/campuses/${accessCampus.id}/users/${userId}?schoolId=${selectedSchoolId}`, {
        method: 'DELETE',
      });
      showToast('Campus access revoked. User no longer has access to this campus.');
      await loadCampusEligibleUsers(accessCampus.id);
      await loadAcademicsData();
      if (isCampusDetailOpen && activeDetailCampus?.id === accessCampus.id) {
        openCampusDetail(accessCampus);
      }
    } catch (err: any) {
      setAccessModalError(err.message || 'Failed to revoke campus access');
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
        <p style={{ color: 'var(--text-secondary)' }}>Loading session...</p>
      </main>
    );
  }

  return (
    <main style={{ minHeight: '100vh', padding: '2rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '1.75rem', maxWidth: '1150px', margin: '0 auto' }}>
      {/* Header */}
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '1.25rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <Link href="/dashboard" className="btn-secondary" style={{ padding: '0.4rem 0.75rem' }}>
            <ArrowLeft size={16} />
            <span>Dashboard</span>
          </Link>
          <div>
            <h1 style={{ fontSize: '1.45rem', fontWeight: 800 }}>
              Academic <span className="gold-gradient-text">Structure</span>
            </h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Sessions &bull; Terms &bull; Classes &bull; Streams (Arms) &bull; Campuses
            </p>
          </div>
        </div>

        {/* School Selector */}
        {availableSchools.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <School size={18} color="var(--teal-accent)" />
            <select
              id="academic-school-select"
              value={selectedSchoolId}
              onChange={(e) => setSelectedSchoolId(e.target.value)}
              style={{
                background: 'rgba(15, 39, 68, 0.8)',
                border: '1px solid var(--border-focus)',
                color: 'var(--text-primary)',
                padding: '0.4rem 0.85rem',
                borderRadius: '8px',
                fontSize: '0.85rem',
                fontWeight: 600,
                outline: 'none'
              }}
            >
              {availableSchools.map(s => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>
          </div>
        )}
      </header>

      {/* Toast & Error Alerts */}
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
        <div role="alert" aria-live="assertive" style={{
          background: 'var(--danger-bg)',
          border: '1px solid var(--danger)',
          color: 'var(--danger-text)',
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

      {/* Tabs Navigation */}
      <div style={{ display: 'flex', gap: '0.5rem', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.5rem' }}>
        <button
          id="tab-years-terms"
          onClick={() => setActiveTab('years-terms')}
          style={{
            background: activeTab === 'years-terms' ? 'rgba(217, 119, 6, 0.2)' : 'transparent',
            border: activeTab === 'years-terms' ? '1px solid var(--gold-primary)' : '1px solid transparent',
            color: activeTab === 'years-terms' ? '#FDE68A' : 'var(--text-secondary)',
            padding: '0.5rem 1.25rem',
            borderRadius: '8px',
            fontSize: '0.9rem',
            fontWeight: 700,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem'
          }}
        >
          <Calendar size={16} />
          <span>Sessions & Terms</span>
        </button>

        <button
          id="tab-classes-arms"
          onClick={() => setActiveTab('classes-arms')}
          style={{
            background: activeTab === 'classes-arms' ? 'rgba(20, 184, 166, 0.2)' : 'transparent',
            border: activeTab === 'classes-arms' ? '1px solid var(--teal-primary)' : '1px solid transparent',
            color: activeTab === 'classes-arms' ? '#5EEAD4' : 'var(--text-secondary)',
            padding: '0.5rem 1.25rem',
            borderRadius: '8px',
            fontSize: '0.9rem',
            fontWeight: 700,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem'
          }}
        >
          <Layers size={16} />
          <span>Classes & Streams (Arms)</span>
        </button>

        <button
          id="tab-campuses"
          onClick={() => setActiveTab('campuses')}
          style={{
            background: activeTab === 'campuses' ? 'rgba(59, 130, 246, 0.2)' : 'transparent',
            border: activeTab === 'campuses' ? '1px solid #3B82F6' : '1px solid transparent',
            color: activeTab === 'campuses' ? '#93C5FD' : 'var(--text-secondary)',
            padding: '0.5rem 1.25rem',
            borderRadius: '8px',
            fontSize: '0.9rem',
            fontWeight: 700,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem'
          }}
        >
          <Building2 size={16} />
          <span>Campuses</span>
        </button>

        <button
          id="nav-subjects-tab-btn"
          onClick={() => router.push(`/dashboard/subjects?schoolId=${selectedSchoolId}`)}
          className="btn-secondary"
          style={{
            padding: '0.5rem 1.25rem',
            borderRadius: '8px',
            fontSize: '0.9rem',
            fontWeight: 600,
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            marginLeft: 'auto',
          }}
        >
          <BookOpen size={16} color="var(--gold-primary)" />
          <span>Subject Catalog &rarr;</span>
        </button>
      </div>

      {loadingData ? (
        <p style={{ color: 'var(--text-secondary)' }}>Loading academic data...</p>
      ) : (
        <>
          {/* TAB 1: ACADEMIC YEARS & TERMS */}
          {activeTab === 'years-terms' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
                <h3 style={{ fontSize: '1.2rem', fontWeight: 700 }}>Academic Sessions</h3>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                    <input
                      id="toggle-inactive-sessions"
                      type="checkbox"
                      checked={showInactiveSessions}
                      onChange={(e) => setShowInactiveSessions(e.target.checked)}
                    />
                    <span>Show Inactive / Archived</span>
                  </label>
                  <button
                    id="open-create-year-btn"
                    onClick={() => { setModalError(null); setIsYearModalOpen(true); }}
                    className="btn-primary"
                    style={{ padding: '0.45rem 0.95rem', fontSize: '0.85rem' }}
                  >
                    <Plus size={16} />
                    <span>New Academic Session</span>
                  </button>
                </div>
              </div>

              {filteredYears.length === 0 ? (
                <p style={{ color: 'var(--text-muted)' }}>
                  {years.length === 0
                    ? 'No academic years configured for this school.'
                    : 'No active academic sessions match the current filter. Enable "Show Inactive / Archived" to inspect archived sessions.'}
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                  {filteredYears.map((y) => {
                    const isYearArchived = Boolean(y.status && y.status !== 'ACTIVE');
                    return (
                    <div
                      key={y.id}
                      className="glass-panel"
                      style={{
                        padding: '1.5rem',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '1rem',
                        border: isYearArchived ? '1px dashed rgba(148, 163, 184, 0.42)' : undefined,
                        opacity: isYearArchived ? 0.85 : 1,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                          <Calendar size={22} color={y.isCurrent ? '#F59E0B' : 'var(--text-secondary)'} />
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                              <h4 style={{ fontSize: '1.15rem', fontWeight: 700 }}>{y.name}</h4>
                              <span style={{ fontSize: '0.75rem', background: 'rgba(255,255,255,0.08)', padding: '2px 6px', borderRadius: '4px' }}>
                                {y.code}
                              </span>
                              {y.isCurrent && (
                                <span style={{
                                  fontSize: '0.7rem',
                                  padding: '2px 8px',
                                  borderRadius: '9999px',
                                  fontWeight: 700,
                                  background: 'rgba(245, 158, 11, 0.2)',
                                  color: '#FDE68A',
                                  border: '1px solid var(--gold-primary)'
                                }}>
                                  ACTIVE SESSION
                                </span>
                              )}
                              {isYearArchived && (
                                <span style={{
                                  fontSize: '0.7rem',
                                  padding: '2px 8px',
                                  borderRadius: '9999px',
                                  fontWeight: 700,
                                  background: 'rgba(148, 163, 184, 0.2)',
                                  color: '#CBD5E1',
                                  border: '1px solid rgba(148, 163, 184, 0.45)',
                                }}>
                                  {y.status}
                                </span>
                              )}
                            </div>
                            <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                              {new Date(y.startDate).toLocaleDateString()} &ndash; {new Date(y.endDate).toLocaleDateString()}
                            </p>
                          </div>
                        </div>

                        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                          {!y.isCurrent && !isYearArchived && (
                            <button
                              id={`set-current-year-${y.code}`}
                              onClick={() => handleSetCurrentYear(y.id)}
                              className="btn-secondary"
                              style={{ padding: '0.35rem 0.75rem', fontSize: '0.75rem', width: 'auto' }}
                            >
                              <Star size={14} />
                              <span>Set as Current</span>
                            </button>
                          )}
                          {!isYearArchived && (
                            <button
                              id={`add-term-btn-${y.code}`}
                              onClick={() => { setModalError(null); setTermYearId(y.id); setIsTermModalOpen(true); }}
                              style={{
                                background: 'rgba(20, 184, 166, 0.15)',
                                border: '1px solid var(--teal-primary)',
                                color: '#5EEAD4',
                                borderRadius: '6px',
                                padding: '0.35rem 0.75rem',
                                fontSize: '0.75rem',
                                cursor: 'pointer',
                                fontWeight: 600,
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.3rem'
                              }}
                            >
                              <Plus size={14} />
                              <span>Add Term</span>
                            </button>
                          )}
                          <button
                            id={`edit-year-btn-${y.code}`}
                            onClick={() => openEditYearModal(y)}
                            className="btn-secondary"
                            style={{ padding: '0.35rem 0.65rem', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.25rem', width: 'auto' }}
                          >
                            <Edit size={13} />
                            <span>Edit</span>
                          </button>
                          {!isYearArchived ? (
                            <button
                              id={`archive-year-btn-${y.code}`}
                              disabled={Boolean(y.isCurrent)}
                              title={y.isCurrent ? 'Switch current session before archiving' : 'Archive session'}
                              onClick={() => {
                                setModalError(null);
                                setArchiveTarget({ type: 'YEAR', id: y.id, name: y.name, nextStatus: 'ARCHIVED' });
                              }}
                              className="btn-secondary"
                              style={{
                                padding: '0.35rem 0.65rem',
                                fontSize: '0.75rem',
                                width: 'auto',
                                color: '#FCD34D',
                                opacity: y.isCurrent ? 0.45 : 1,
                                cursor: y.isCurrent ? 'not-allowed' : 'pointer',
                              }}
                            >
                              Archive
                            </button>
                          ) : (
                            <button
                              id={`reactivate-year-btn-${y.code}`}
                              onClick={() => {
                                setModalError(null);
                                setArchiveTarget({ type: 'YEAR', id: y.id, name: y.name, nextStatus: 'ACTIVE' });
                              }}
                              className="btn-secondary"
                              style={{ padding: '0.35rem 0.65rem', fontSize: '0.75rem', width: 'auto', color: '#6EE7B7' }}
                            >
                              Reactivate
                            </button>
                          )}
                          <button
                            id={`delete-year-btn-${y.code}`}
                            disabled={Boolean(y.isCurrent)}
                            title={y.isCurrent ? 'Switch current session before deleting' : 'Delete unused session'}
                            onClick={() => {
                              setModalError(null);
                              setDeleteTarget({ type: 'YEAR', id: y.id, name: y.name, code: y.code });
                            }}
                            style={{
                              background: 'rgba(239, 68, 68, 0.12)',
                              border: '1px solid rgba(239, 68, 68, 0.35)',
                              color: '#FCA5A5',
                              borderRadius: '6px',
                              padding: '0.35rem 0.65rem',
                              fontSize: '0.75rem',
                              cursor: y.isCurrent ? 'not-allowed' : 'pointer',
                              opacity: y.isCurrent ? 0.45 : 1,
                              fontWeight: 600,
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.25rem',
                            }}
                          >
                            <Trash2 size={13} />
                            <span>Delete</span>
                          </button>
                        </div>
                      </div>

                      {/* Terms under Year */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', paddingLeft: '1.25rem', borderLeft: '2px solid var(--border-subtle)' }}>
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                          Terms in Session:
                        </span>
                        {(!y.terms || y.terms.length === 0) ? (
                          <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>No terms added yet.</p>
                        ) : (
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))', gap: '0.75rem' }}>
                            {y.terms.map((t: any) => {
                              const isTermArchived = Boolean(t.status && t.status !== 'ACTIVE');
                              return (
                              <div key={t.id} style={{
                                background: isTermArchived ? 'rgba(255, 255, 255, 0.02)' : 'rgba(255, 255, 255, 0.04)',
                                border: t.isCurrent
                                  ? '1px solid var(--teal-primary)'
                                  : isTermArchived
                                    ? '1px dashed rgba(148, 163, 184, 0.42)'
                                    : '1px solid var(--border-subtle)',
                                borderRadius: '8px',
                                padding: '0.75rem 1rem',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '0.6rem',
                                opacity: isTermArchived ? 0.85 : 1,
                              }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                                  <div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                                      <Clock size={14} color="var(--teal-accent)" />
                                      <span style={{ fontSize: '0.85rem', fontWeight: 700 }}>{t.name}</span>
                                      {t.isCurrent && (
                                        <span style={{ fontSize: '0.65rem', padding: '1px 5px', borderRadius: '4px', background: 'rgba(20, 184, 166, 0.25)', color: '#5EEAD4', fontWeight: 700 }}>
                                          ACTIVE
                                        </span>
                                      )}
                                      {isTermArchived && (
                                        <span style={{ fontSize: '0.65rem', padding: '1px 5px', borderRadius: '4px', background: 'rgba(148, 163, 184, 0.2)', color: '#CBD5E1', fontWeight: 700 }}>
                                          {t.status}
                                        </span>
                                      )}
                                    </div>
                                    <p style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                      {new Date(t.startDate).toLocaleDateString()} &ndash; {new Date(t.endDate).toLocaleDateString()}
                                    </p>
                                  </div>

                                  {!t.isCurrent && !isTermArchived && !isYearArchived && (
                                    <button
                                      id={`set-current-term-${t.code}`}
                                      onClick={() => handleSetCurrentTerm(t.id)}
                                      style={{
                                        background: 'transparent',
                                        border: '1px solid var(--border-subtle)',
                                        color: 'var(--text-secondary)',
                                        borderRadius: '4px',
                                        padding: '2px 6px',
                                        fontSize: '0.65rem',
                                        cursor: 'pointer'
                                      }}
                                    >
                                      Activate
                                    </button>
                                  )}
                                </div>

                                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                                  <button
                                    id={`edit-term-btn-${t.code}`}
                                    onClick={() => openEditTermModal(t, y)}
                                    style={{
                                      background: 'transparent',
                                      border: '1px solid var(--border-subtle)',
                                      color: 'var(--text-secondary)',
                                      borderRadius: '4px',
                                      padding: '2px 7px',
                                      fontSize: '0.65rem',
                                      cursor: 'pointer',
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: '0.2rem',
                                    }}
                                  >
                                    <Edit size={11} />
                                    <span>Edit</span>
                                  </button>
                                  {!isTermArchived ? (
                                    <button
                                      id={`archive-term-btn-${t.code}`}
                                      disabled={Boolean(t.isCurrent)}
                                      title={t.isCurrent ? 'Activate another term before archiving' : 'Archive term'}
                                      onClick={() => {
                                        setModalError(null);
                                        setArchiveTarget({ type: 'TERM', id: t.id, name: t.name, nextStatus: 'ARCHIVED' });
                                      }}
                                      style={{
                                        background: 'transparent',
                                        border: '1px solid var(--border-subtle)',
                                        color: '#FCD34D',
                                        borderRadius: '4px',
                                        padding: '2px 7px',
                                        fontSize: '0.65rem',
                                        cursor: t.isCurrent ? 'not-allowed' : 'pointer',
                                        opacity: t.isCurrent ? 0.45 : 1,
                                      }}
                                    >
                                      Archive
                                    </button>
                                  ) : (
                                    <button
                                      id={`reactivate-term-btn-${t.code}`}
                                      disabled={isYearArchived}
                                      title={isYearArchived ? 'Reactivate parent academic session first' : 'Reactivate term'}
                                      onClick={() => {
                                        setModalError(null);
                                        setArchiveTarget({ type: 'TERM', id: t.id, name: t.name, nextStatus: 'ACTIVE' });
                                      }}
                                      style={{
                                        background: 'transparent',
                                        border: '1px solid var(--border-subtle)',
                                        color: '#6EE7B7',
                                        borderRadius: '4px',
                                        padding: '2px 7px',
                                        fontSize: '0.65rem',
                                        cursor: isYearArchived ? 'not-allowed' : 'pointer',
                                        opacity: isYearArchived ? 0.45 : 1,
                                      }}
                                    >
                                      Reactivate
                                    </button>
                                  )}
                                  <button
                                    id={`delete-term-btn-${t.code}`}
                                    disabled={Boolean(t.isCurrent)}
                                    title={t.isCurrent ? 'Activate another term before deleting' : 'Delete unused term'}
                                    onClick={() => {
                                      setModalError(null);
                                      setDeleteTarget({ type: 'TERM', id: t.id, name: t.name, code: t.code });
                                    }}
                                    style={{
                                      background: 'rgba(239, 68, 68, 0.1)',
                                      border: '1px solid rgba(239, 68, 68, 0.35)',
                                      color: '#FCA5A5',
                                      borderRadius: '4px',
                                      padding: '2px 7px',
                                      fontSize: '0.65rem',
                                      cursor: t.isCurrent ? 'not-allowed' : 'pointer',
                                      opacity: t.isCurrent ? 0.45 : 1,
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: '0.2rem',
                                    }}
                                  >
                                    <Trash2 size={11} />
                                    <span>Delete</span>
                                  </button>
                                </div>
                              </div>
                            );})}
                          </div>
                        )}
                      </div>
                    </div>
                  );})}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: CLASSES & CLASS ARMS */}
          {activeTab === 'classes-arms' && (() => {
            const contextYear = years.find((y: any) => y.id === selectedContextYearId) || years.find((y: any) => y.isCurrent) || years[0];
            const activeTermInContext = contextYear?.terms?.find((t: any) => t.isCurrent);
            const contextTerms = contextYear?.terms || [];

            return (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                {/* Header with Title and Action */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
                  <div>
                    <h3 style={{ fontSize: '1.25rem', fontWeight: 800 }}>Academic Classes & Streams (Arms)</h3>
                    <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '0.2rem' }}>
                      Curriculum grade levels and stream cohorts. Reusable across academic years.
                    </p>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                      <input
                        id="toggle-inactive-classes"
                        type="checkbox"
                        checked={showInactiveClasses}
                        onChange={(e) => setShowInactiveClasses(e.target.checked)}
                      />
                      <span>Show Inactive / Archived</span>
                    </label>
                    <button
                      id="open-create-class-btn"
                      onClick={() => { setModalError(null); setIsClassModalOpen(true); }}
                      className="btn-primary"
                      style={{ padding: '0.45rem 0.95rem', fontSize: '0.85rem' }}
                    >
                      <Plus size={16} />
                      <span>New Class</span>
                    </button>
                  </div>
                </div>

                {/* Context Selector & Information Banner */}
                <div
                  id="academic-session-context-bar"
                  className="glass-panel"
                  style={{
                    padding: '1.25rem 1.5rem',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '1rem',
                    borderLeft: '4px solid var(--teal-primary)',
                    background: 'rgba(15, 39, 68, 0.45)'
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: 'var(--text-secondary)', fontWeight: 700, letterSpacing: '0.05em' }}>
                        Academic Session:
                      </span>

                      {contextYear ? (
                        <span
                          id="active-context-session-pill"
                          style={{
                            fontSize: '0.8rem',
                            fontWeight: 700,
                            padding: '3px 9px',
                            borderRadius: '6px',
                            background: contextYear.isCurrent ? 'rgba(217, 119, 6, 0.2)' : 'rgba(255, 255, 255, 0.08)',
                            color: contextYear.isCurrent ? '#FDE68A' : 'var(--text-primary)',
                            border: contextYear.isCurrent ? '1px solid var(--gold-primary)' : '1px solid var(--border-subtle)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.35rem'
                          }}
                        >
                          <Calendar size={13} color="var(--gold-glow)" />
                          <span>{contextYear.name}</span>
                          {contextYear.isCurrent && (
                            <span style={{ fontSize: '0.65rem', padding: '1px 5px', borderRadius: '4px', background: 'rgba(245, 158, 11, 0.3)', color: '#FEF3C7', fontWeight: 800 }}>
                              CURRENT SESSION
                            </span>
                          )}
                        </span>
                      ) : (
                        <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>No Session Configured</span>
                      )}
                    </div>

                    {/* All Terms belonging to this Academic Session */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: 'var(--text-secondary)', fontWeight: 700, letterSpacing: '0.05em' }}>
                        Session Terms ({contextTerms.length}):
                      </span>

                      {contextTerms.length === 0 ? (
                        <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                          No terms configured for this academic session
                        </span>
                      ) : (
                        <div id="context-terms-list" style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                          {contextTerms.map((t: any) => (
                            <span
                              key={t.id}
                              id={`context-term-pill-${t.id}`}
                              data-term-id={t.id}
                              data-term-current={t.isCurrent ? 'true' : 'false'}
                              style={{
                                fontSize: '0.8rem',
                                fontWeight: 600,
                                padding: '3px 9px',
                                borderRadius: '6px',
                                background: t.isCurrent ? 'rgba(20, 184, 166, 0.2)' : 'rgba(255, 255, 255, 0.06)',
                                color: t.isCurrent ? '#5EEAD4' : 'var(--text-primary)',
                                border: t.isCurrent ? '1px solid var(--teal-primary)' : '1px solid var(--border-subtle)',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.35rem'
                              }}
                            >
                              <Clock size={12} color={t.isCurrent ? 'var(--teal-accent)' : 'var(--text-muted)'} />
                              <span>{t.name}</span>
                              {t.isCurrent ? (
                                <span style={{ fontSize: '0.65rem', padding: '1px 5px', borderRadius: '4px', background: 'rgba(20, 184, 166, 0.3)', color: '#CCFBF1', fontWeight: 800 }}>
                                  ACTIVE
                                </span>
                              ) : (
                                <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>
                                  ({new Date(t.startDate).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })} &ndash; {new Date(t.endDate).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })})
                                </span>
                              )}
                            </span>
                          ))}
                          {!contextTerms.some((t: any) => t.isCurrent) && (
                            <span style={{ fontSize: '0.7rem', color: '#FCD34D', padding: '2px 7px', borderRadius: '4px', background: 'rgba(245, 158, 11, 0.1)', border: '1px solid rgba(245, 158, 11, 0.25)' }}>
                              (No Term Set as Active)
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Campus Scope Indicator */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: 'var(--text-secondary)', fontWeight: 700, letterSpacing: '0.05em' }}>
                        Campus Scope:
                      </span>
                      {selectedCampus === 'ALL' ? (
                        <span id="campus-scope-pill" style={{ fontSize: '0.8rem', padding: '2px 8px', borderRadius: '4px', background: 'rgba(255, 255, 255, 0.06)', color: 'var(--text-secondary)', border: '1px solid var(--border-subtle)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                          <School size={12} color="var(--text-muted)" />
                          <span>All Campuses (School-Wide)</span>
                        </span>
                      ) : (
                        <span id="campus-scope-pill" style={{ fontSize: '0.8rem', fontWeight: 600, padding: '2px 8px', borderRadius: '4px', background: 'rgba(59, 130, 246, 0.15)', color: '#93C5FD', border: '1px solid rgba(59, 130, 246, 0.3)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                          <MapPin size={12} color="#93C5FD" />
                          <span>{activeCampus?.name || selectedCampus} ({selectedCampus})</span>
                        </span>
                      )}
                    </div>

                    <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                      Classes and streams are reusable structural assets. Placements and roster views below reflect the selected session.
                    </p>
                  </div>

                  {/* Session Context Switcher */}
                  {years.length > 1 && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 600 }}>Inspect Session:</span>
                      <select
                        id="context-session-select"
                        className="select-field"
                        value={contextYear?.id || ''}
                        onChange={(e) => {
                          const newYearId = e.target.value;
                          setSelectedContextYearId(newYearId);
                          setRosterYearId(newYearId);
                        }}
                        style={{ padding: '0.35rem 0.65rem', fontSize: '0.8rem', minWidth: '180px' }}
                      >
                        {years.map((y: any) => (
                          <option key={y.id} value={y.id}>
                            {y.name} {y.isCurrent ? '(Current)' : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {filteredClasses.length === 0 ? (
                  <div style={{ padding: '2.5rem 1rem', textAlign: 'center', background: 'rgba(255, 255, 255, 0.02)', borderRadius: '10px', border: '1px dashed var(--border-subtle)' }}>
                    <MapPin size={32} color="var(--text-muted)" style={{ margin: '0 auto 0.75rem' }} />
                    <p style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>
                      No classes or streams found for {activeCampus?.name || selectedCampus}.
                    </p>
                    {selectedCampus !== 'ALL' && (
                      <button
                        onClick={() => setSelectedCampus('ALL')}
                        style={{ marginTop: '0.75rem', background: 'transparent', border: '1px solid var(--teal-primary)', color: '#5EEAD4', borderRadius: '6px', padding: '0.35rem 0.85rem', fontSize: '0.8rem', cursor: 'pointer' }}
                      >
                        Show All Campuses
                      </button>
                    )}
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                    {filteredClasses.map((c) => (
                      <div key={c.id} className="glass-panel" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                            <Layers size={22} color="var(--teal-accent)" />
                            <div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                                <h4 style={{ fontSize: '1.15rem', fontWeight: 700, opacity: c.status && c.status !== 'ACTIVE' ? 0.65 : 1 }}>{c.name}</h4>
                                <span style={{ fontSize: '0.75rem', background: 'rgba(255,255,255,0.08)', padding: '2px 6px', borderRadius: '4px' }}>
                                  Code: {c.code}
                                </span>
                                <span
                                  data-testid={`class-status-${c.code}`}
                                  style={{
                                    fontSize: '0.68rem',
                                    fontWeight: 700,
                                    padding: '2px 7px',
                                    borderRadius: '999px',
                                    background: !c.status || c.status === 'ACTIVE'
                                      ? 'rgba(16, 185, 129, 0.16)'
                                      : c.status === 'INACTIVE'
                                      ? 'rgba(245, 158, 11, 0.16)'
                                      : 'rgba(148, 163, 184, 0.16)',
                                    color: !c.status || c.status === 'ACTIVE' ? '#6EE7B7' : c.status === 'INACTIVE' ? '#FCD34D' : '#CBD5E1',
                                  }}
                                >
                                  {c.status || 'ACTIVE'}
                                </span>
                              </div>
                              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Display Order: {c.displayOrder}</p>
                            </div>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                            <button
                              id={`edit-class-btn-${c.code}`}
                              onClick={() => openEditClassModal(c)}
                              className="btn-secondary"
                              style={{ padding: '0.35rem 0.65rem', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.25rem', width: 'auto' }}
                            >
                              <Edit size={13} />
                              <span>Edit</span>
                            </button>
                            {(!c.status || c.status === 'ACTIVE') ? (
                              <button
                                id={`archive-class-btn-${c.code}`}
                                onClick={() => handleSetClassStatus(c, 'ARCHIVED')}
                                className="btn-secondary"
                                style={{ padding: '0.35rem 0.65rem', fontSize: '0.75rem', width: 'auto', color: '#FCD34D' }}
                              >
                                Archive
                              </button>
                            ) : (
                              <button
                                id={`reactivate-class-btn-${c.code}`}
                                onClick={() => handleSetClassStatus(c, 'ACTIVE')}
                                className="btn-secondary"
                                style={{ padding: '0.35rem 0.65rem', fontSize: '0.75rem', width: 'auto', color: '#6EE7B7' }}
                              >
                                Reactivate
                              </button>
                            )}
                            <button
                              id={`delete-class-btn-${c.code}`}
                              onClick={() => {
                                setModalError(null);
                                setDeleteTarget({ type: 'CLASS', id: c.id, name: c.name, code: c.code });
                              }}
                              style={{
                                background: 'rgba(239, 68, 68, 0.12)',
                                border: '1px solid rgba(239, 68, 68, 0.35)',
                                color: '#FCA5A5',
                                borderRadius: '6px',
                                padding: '0.35rem 0.65rem',
                                fontSize: '0.75rem',
                                cursor: 'pointer',
                                fontWeight: 600,
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.25rem',
                              }}
                            >
                              <Trash2 size={13} />
                              <span>Delete</span>
                            </button>
                            <button
                              id={`view-roster-btn-${c.code}`}
                              onClick={() => openClassRoster(c)}
                              style={{
                                background: 'rgba(20, 184, 166, 0.15)',
                                border: '1px solid var(--teal-primary)',
                                color: '#5EEAD4',
                                borderRadius: '6px',
                                padding: '0.35rem 0.75rem',
                                fontSize: '0.75rem',
                                cursor: 'pointer',
                                fontWeight: 600,
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.3rem'
                              }}
                            >
                              <Users size={14} />
                              <span>Class Roster</span>
                            </button>
                            <button
                              id={`add-arm-btn-${c.code}`}
                              onClick={() => {
                                setModalError(null);
                                setArmClassId(c.id);
                                if (activeCampus) {
                                  setArmCampusId(activeCampus.id);
                                } else {
                                  setArmCampusId('');
                                }
                                setIsArmModalOpen(true);
                              }}
                              style={{
                                background: 'rgba(217, 119, 6, 0.15)',
                                border: '1px solid var(--gold-primary)',
                                color: '#FDE68A',
                                borderRadius: '6px',
                                padding: '0.35rem 0.75rem',
                                fontSize: '0.75rem',
                                cursor: 'pointer',
                                fontWeight: 600,
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.3rem'
                              }}
                            >
                              <Plus size={14} />
                              <span>Add Stream (Arm)</span>
                            </button>
                          </div>
                        </div>

                        {/* Context Strip on Class Card */}
                        <div style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          flexWrap: 'wrap',
                          gap: '0.6rem',
                          padding: '0.5rem 0.85rem',
                          borderRadius: '8px',
                          background: 'rgba(255, 255, 255, 0.03)',
                          border: '1px solid var(--border-subtle)',
                          fontSize: '0.8rem'
                        }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                            <span style={{ color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                              <Calendar size={13} color="var(--gold-glow)" />
                              <span>Session: <strong style={{ color: 'var(--text-primary)' }}>{contextYear ? contextYear.name : 'Unassigned'}</strong></span>
                            </span>

                            <span style={{ color: 'var(--border-subtle)' }}>&bull;</span>

                            <span style={{ color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                              <Clock size={13} color="var(--teal-accent)" />
                              <span>
                                Terms: <strong style={{ color: activeTermInContext ? '#5EEAD4' : 'var(--text-primary)' }}>
                                  {activeTermInContext
                                    ? `${activeTermInContext.name} (Active)`
                                    : contextTerms.length > 0
                                      ? `${contextTerms.length} Terms (${contextTerms.map((t: any) => t.name).join(', ')})`
                                      : 'No Terms Configured'}
                                </strong>
                              </span>
                            </span>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', background: 'rgba(255, 255, 255, 0.05)', padding: '2px 8px', borderRadius: '4px' }}>
                              {c.arms?.length || 0} {c.arms?.length === 1 ? 'Stream' : 'Streams'} {selectedCampus !== 'ALL' ? `(${selectedCampus})` : 'Configured'}
                              {!showInactiveClasses && c.totalArmsCount > (c.arms?.length || 0) ? ` (${c.totalArmsCount} total)` : ''}
                            </span>
                            <span style={{ fontSize: '0.75rem', color: 'var(--teal-accent)', background: 'rgba(20, 184, 166, 0.1)', border: '1px solid rgba(20, 184, 166, 0.2)', padding: '2px 8px', borderRadius: '4px' }}>
                              Reusable Grade Level
                            </span>
                          </div>
                        </div>

                        {/* Arms under Class */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', paddingLeft: '1.25rem', borderLeft: '2px solid var(--border-subtle)' }}>
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
                            Class Arms (Assigned per Campus):
                          </span>
                          {(!c.arms || c.arms.length === 0) ? (
                            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>No arms created for this class yet.</p>
                          ) : (
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '0.75rem' }}>
                              {c.arms.map((a: any) => (
                                <div key={a.id} style={{
                                  background: a.status === 'ARCHIVED'
                                    ? 'rgba(148, 163, 184, 0.04)'
                                    : a.status === 'INACTIVE'
                                    ? 'rgba(245, 158, 11, 0.04)'
                                    : 'rgba(255, 255, 255, 0.04)',
                                  border: a.status === 'ARCHIVED'
                                    ? '1px dashed rgba(148, 163, 184, 0.42)'
                                    : a.status === 'INACTIVE'
                                    ? '1px dashed rgba(245, 158, 11, 0.45)'
                                    : '1px solid var(--border-subtle)',
                                  borderRadius: '8px',
                                  padding: '0.85rem 1rem',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: '0.6rem',
                                  opacity: a.status && a.status !== 'ACTIVE' ? 0.78 : 1,
                                }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.5rem' }}>
                                    <div>
                                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                                        <Sparkles size={14} color="var(--gold-glow)" />
                                        <span style={{ fontSize: '0.9rem', fontWeight: 700, opacity: a.status && a.status !== 'ACTIVE' ? 0.65 : 1 }}>{c.name} - {a.name}</span>
                                        <span
                                          data-testid={`arm-status-${a.code}`}
                                          style={{
                                            fontSize: '0.65rem',
                                            fontWeight: 700,
                                            padding: '1px 6px',
                                            borderRadius: '999px',
                                            background: !a.status || a.status === 'ACTIVE'
                                              ? 'rgba(16, 185, 129, 0.16)'
                                              : a.status === 'INACTIVE'
                                              ? 'rgba(245, 158, 11, 0.16)'
                                              : 'rgba(148, 163, 184, 0.16)',
                                            color: !a.status || a.status === 'ACTIVE' ? '#6EE7B7' : a.status === 'INACTIVE' ? '#FCD34D' : '#CBD5E1',
                                          }}
                                        >
                                          {a.status || 'ACTIVE'}
                                        </span>
                                      </div>
                                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.2rem' }}>
                                        <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>Code: {a.code}</span>
                                        {a.capacity && (
                                          <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Cap: {a.capacity} seats</span>
                                        )}
                                      </div>
                                    </div>

                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                                      <button
                                        id={`edit-arm-btn-${a.code}`}
                                        onClick={() => openEditArmModal(a, c)}
                                        style={{
                                          background: 'rgba(255, 255, 255, 0.06)',
                                          border: '1px solid var(--border-subtle)',
                                          color: 'var(--text-primary)',
                                          borderRadius: '4px',
                                          padding: '3px 7px',
                                          fontSize: '0.72rem',
                                          cursor: 'pointer',
                                          display: 'flex',
                                          alignItems: 'center',
                                          gap: '0.2rem',
                                        }}
                                      >
                                        <Edit size={11} />
                                        <span>Edit</span>
                                      </button>
                                      {(!a.status || a.status === 'ACTIVE') ? (
                                        <button
                                          id={`archive-arm-btn-${a.code}`}
                                          onClick={() => handleSetArmStatus(a, 'ARCHIVED')}
                                          style={{
                                            background: 'rgba(245, 158, 11, 0.12)',
                                            border: '1px solid rgba(245, 158, 11, 0.35)',
                                            color: '#FCD34D',
                                            borderRadius: '4px',
                                            padding: '3px 7px',
                                            fontSize: '0.72rem',
                                            cursor: 'pointer',
                                          }}
                                        >
                                          Archive
                                        </button>
                                      ) : (
                                        <button
                                          id={`reactivate-arm-btn-${a.code}`}
                                          onClick={() => handleSetArmStatus(a, 'ACTIVE')}
                                          style={{
                                            background: 'rgba(16, 185, 129, 0.12)',
                                            border: '1px solid rgba(16, 185, 129, 0.35)',
                                            color: '#6EE7B7',
                                            borderRadius: '4px',
                                            padding: '3px 7px',
                                            fontSize: '0.72rem',
                                            cursor: 'pointer',
                                          }}
                                        >
                                          Reactivate
                                        </button>
                                      )}
                                      <button
                                        id={`delete-arm-btn-${a.code}`}
                                        onClick={() => {
                                          setModalError(null);
                                          setDeleteTarget({ type: 'ARM', id: a.id, name: `${c.name} - ${a.name}`, code: a.code });
                                        }}
                                        style={{
                                          background: 'rgba(239, 68, 68, 0.12)',
                                          border: '1px solid rgba(239, 68, 68, 0.35)',
                                          color: '#FCA5A5',
                                          borderRadius: '4px',
                                          padding: '3px 7px',
                                          fontSize: '0.72rem',
                                          cursor: 'pointer',
                                          display: 'flex',
                                          alignItems: 'center',
                                          gap: '0.2rem',
                                        }}
                                      >
                                        <Trash2 size={11} />
                                        <span>Delete</span>
                                      </button>
                                      <button
                                        id={`view-arm-roster-btn-${a.code}`}
                                        onClick={() => openClassRoster(c, a)}
                                        style={{
                                          background: 'rgba(20, 184, 166, 0.15)',
                                          border: '1px solid var(--teal-primary)',
                                          color: '#5EEAD4',
                                          borderRadius: '4px',
                                          padding: '3px 8px',
                                          fontSize: '0.75rem',
                                          cursor: 'pointer',
                                          fontWeight: 600,
                                          display: 'flex',
                                          alignItems: 'center',
                                          gap: '0.25rem'
                                        }}
                                      >
                                        <Users size={12} />
                                        <span>Roster</span>
                                      </button>
                                    </div>
                                  </div>

                                  {/* Context Badges on Arm Card */}
                                  {(() => {
                                    const ctx = getArmCardContextPresentation({
                                      armStatus: a.status,
                                      contextYearName: contextYear?.name,
                                      activeTermName: activeTermInContext?.name,
                                      contextTermCount: contextTerms.length,
                                    });
                                    return (
                                      <div style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        flexWrap: 'wrap',
                                        gap: '0.4rem',
                                        borderTop: '1px solid rgba(255, 255, 255, 0.05)',
                                        paddingTop: '0.5rem',
                                        fontSize: '0.7rem'
                                      }}>
                                        <span style={{
                                          padding: '2px 6px',
                                          borderRadius: '4px',
                                          background: ctx.isOperational ? 'rgba(217, 119, 6, 0.12)' : 'rgba(148, 163, 184, 0.08)',
                                          color: ctx.isOperational ? '#FDE68A' : 'var(--text-muted)',
                                          border: ctx.isOperational ? '1px solid rgba(217, 119, 6, 0.25)' : '1px solid rgba(148, 163, 184, 0.2)',
                                          display: 'flex',
                                          alignItems: 'center',
                                          gap: '0.25rem'
                                        }}>
                                          <Calendar size={10} />
                                          {ctx.sessionBadgeText}
                                        </span>

                                        <span style={{
                                          padding: '2px 6px',
                                          borderRadius: '4px',
                                          background: ctx.termBadgeVariant === 'active-teal'
                                            ? 'rgba(20, 184, 166, 0.12)'
                                            : ctx.termBadgeVariant === 'muted'
                                            ? 'rgba(148, 163, 184, 0.08)'
                                            : 'rgba(255, 255, 255, 0.05)',
                                          color: ctx.termBadgeVariant === 'active-teal'
                                            ? '#5EEAD4'
                                            : ctx.termBadgeVariant === 'muted'
                                            ? 'var(--text-muted)'
                                            : 'var(--text-secondary)',
                                          border: ctx.termBadgeVariant === 'active-teal'
                                            ? '1px solid rgba(20, 184, 166, 0.25)'
                                            : ctx.termBadgeVariant === 'muted'
                                            ? '1px solid rgba(148, 163, 184, 0.2)'
                                            : '1px solid var(--border-subtle)',
                                          display: 'flex',
                                          alignItems: 'center',
                                          gap: '0.25rem'
                                        }}>
                                          <Clock size={10} />
                                          {ctx.termBadgeText}
                                        </span>

                                        {ctx.statusNotice && (
                                          <span
                                            data-testid={`arm-footer-notice-${a.code}`}
                                            style={{
                                              padding: '2px 6px',
                                              borderRadius: '4px',
                                              background: a.status === 'ARCHIVED' ? 'rgba(148, 163, 184, 0.14)' : 'rgba(245, 158, 11, 0.12)',
                                              color: a.status === 'ARCHIVED' ? '#CBD5E1' : '#FCD34D',
                                              border: a.status === 'ARCHIVED' ? '1px solid rgba(148, 163, 184, 0.3)' : '1px solid rgba(245, 158, 11, 0.3)',
                                              fontWeight: 600,
                                            }}
                                          >
                                            {ctx.statusNotice}
                                          </span>
                                        )}

                                    {a.campus ? (
                                      <span style={{
                                        padding: '2px 6px',
                                        borderRadius: '4px',
                                        background: 'rgba(255, 255, 255, 0.06)',
                                        color: 'var(--text-secondary)',
                                        border: '1px solid var(--border-subtle)',
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '0.25rem'
                                      }}>
                                        <MapPin size={10} />
                                        {a.campus.name}
                                      </span>
                                    ) : (
                                      <span style={{ padding: '2px 6px', borderRadius: '4px', background: 'rgba(255, 255, 255, 0.03)', color: 'var(--text-muted)' }}>
                                        All Campuses
                                      </span>
                                    )}
                                  </div>
                                    );
                                  })()}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {/* TAB 3: CAMPUSES */}
          {activeTab === 'campuses' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 style={{ fontSize: '1.2rem', fontWeight: 700 }}>School Campuses</h3>
                <button
                  id="open-create-campus-btn"
                  onClick={() => { setModalError(null); setIsCampusModalOpen(true); }}
                  className="btn-primary"
                  style={{ padding: '0.45rem 0.95rem', fontSize: '0.85rem' }}
                >
                  <Plus size={16} />
                  <span>New Campus</span>
                </button>
              </div>

              {campuses.length === 0 ? (
                <p style={{ color: 'var(--text-muted)' }}>No campuses configured for this school.</p>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: '1.25rem' }}>
                  {campuses.map((camp) => {
                    const status = camp.status || 'ACTIVE';
                    const isCampActive = status === 'ACTIVE';
                    return (
                      <div
                        key={camp.id}
                        id={`campus-card-${camp.code}`}
                        className="glass-panel"
                        style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem', position: 'relative' }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                            <div style={{
                              width: '42px',
                              height: '42px',
                              borderRadius: '10px',
                              background: 'rgba(59, 130, 246, 0.15)',
                              border: '1px solid rgba(59, 130, 246, 0.3)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0
                            }}>
                              <MapPin size={22} color="#93C5FD" />
                            </div>
                            <div>
                              <h4 style={{ fontSize: '1.15rem', fontWeight: 800 }}>{camp.name}</h4>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginTop: '0.2rem' }}>
                                <span style={{ fontSize: '0.75rem', fontWeight: 700, fontFamily: 'monospace', background: 'rgba(255,255,255,0.08)', padding: '2px 7px', borderRadius: '4px' }}>
                                  {camp.code}
                                </span>
                                <span style={{
                                  fontSize: '0.7rem',
                                  fontWeight: 700,
                                  padding: '2px 7px',
                                  borderRadius: '999px',
                                  background: isCampActive ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                                  color: isCampActive ? '#6EE7B7' : '#FCA5A5',
                                  border: `1px solid ${isCampActive ? 'rgba(16, 185, 129, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`
                                }}>
                                  {status}
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Appointed Campus Administrator */}
                        <div
                          id={`campus-admin-indicator-${camp.code}`}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.45rem',
                            padding: '0.45rem 0.75rem',
                            borderRadius: '6px',
                            background: camp.campusAdministrator ? 'rgba(210, 173, 54, 0.1)' : 'rgba(255, 255, 255, 0.03)',
                            border: `1px solid ${camp.campusAdministrator ? 'rgba(210, 173, 54, 0.25)' : 'var(--border-subtle)'}`,
                            fontSize: '0.78rem'
                          }}
                        >
                          {camp.campusAdministrator ? (
                            <Crown size={15} color="var(--gold-glow)" />
                          ) : (
                            <ShieldAlert size={15} color="var(--text-muted)" />
                          )}
                          <span style={{ color: 'var(--text-muted)' }}>Campus Admin:</span>
                          <strong style={{ color: camp.campusAdministrator ? '#FCD34D' : 'var(--text-secondary)' }}>
                            {camp.campusAdministrator ? camp.campusAdministrator.name : 'Not Appointed'}
                          </strong>
                        </div>

                        {/* Live Metrics Grid */}
                        <div style={{
                          display: 'grid',
                          gridTemplateColumns: 'repeat(3, 1fr)',
                          gap: '0.5rem',
                          background: 'rgba(255, 255, 255, 0.02)',
                          padding: '0.75rem',
                          borderRadius: '8px',
                          border: '1px solid var(--border-subtle)',
                          fontSize: '0.78rem'
                        }}>
                          <div>
                            <div style={{ color: 'var(--text-muted)', fontSize: '0.7rem' }}>Streams (Arms)</div>
                            <div style={{ fontWeight: 700, color: 'var(--teal-accent)', fontSize: '0.95rem' }}>
                              {camp._count?.classArms ?? 0}
                            </div>
                          </div>
                          <div>
                            <div style={{ color: 'var(--text-muted)', fontSize: '0.7rem' }}>Students</div>
                            <div style={{ fontWeight: 700, color: '#93C5FD', fontSize: '0.95rem' }}>
                              {camp._count?.enrollments ?? camp._count?.students ?? 0}
                            </div>
                          </div>
                          <div>
                            <div style={{ color: 'var(--text-muted)', fontSize: '0.7rem' }}>Staff</div>
                            <div style={{ fontWeight: 700, color: '#C084FC', fontSize: '0.95rem' }}>
                              {camp._count?.primaryStaffProfiles ?? 0}
                            </div>
                          </div>
                          <div>
                            <div style={{ color: 'var(--text-muted)', fontSize: '0.7rem' }}>Venues</div>
                            <div style={{ fontWeight: 700, color: '#FCD34D', fontSize: '0.95rem' }}>
                              {camp._count?.classroomVenues ?? 0}
                            </div>
                          </div>
                          <div style={{ gridColumn: 'span 2' }}>
                            <div style={{ color: 'var(--text-muted)', fontSize: '0.7rem' }}>Campus User Scope</div>
                            <div style={{ fontWeight: 700, color: 'var(--gold-glow)', fontSize: '0.95rem' }}>
                              {camp._count?.userSchoolAccess ?? 0} assigned
                            </div>
                          </div>
                        </div>

                        {/* Action Buttons */}
                        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: 'auto', paddingTop: '0.75rem', borderTop: '1px solid var(--border-subtle)' }}>
                          <button
                            id={`view-campus-detail-${camp.code}`}
                            onClick={() => openCampusDetail(camp)}
                            className="btn-secondary"
                            style={{ flex: 1, padding: '0.4rem 0.6rem', fontSize: '0.78rem', justifyContent: 'center' }}
                          >
                            <Info size={14} />
                            <span>Profile & Details</span>
                          </button>
                          <button
                            id={`edit-campus-btn-${camp.code}`}
                            onClick={() => openEditCampusModal(camp)}
                            className="btn-secondary"
                            style={{ padding: '0.4rem 0.6rem', fontSize: '0.78rem' }}
                            title="Edit Campus Details"
                          >
                            <Edit size={14} />
                            <span>Edit</span>
                          </button>
                          <button
                            id={`manage-campus-access-btn-${camp.code}`}
                            onClick={() => openCampusAccessModal(camp)}
                            className="btn-secondary"
                            style={{ padding: '0.4rem 0.6rem', fontSize: '0.78rem' }}
                            title="Manage Campus User Scope"
                          >
                            <ShieldCheck size={14} />
                            <span>Access</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* MODAL 1: Create Academic Year */}
      {isYearModalOpen && (
        <div style={{
          position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh',
          background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1rem'
        }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '440px', padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <h3 style={{ fontSize: '1.25rem', fontWeight: 700 }}>New Academic Session</h3>

            {modalError && (
              <div id="modal-error-alert" className="modal-error-banner" role="alert" aria-live="assertive">
                <AlertCircle size={18} />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleCreateYear} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Session Name</label>
                <input
                  id="year-name-input"
                  required
                  placeholder="e.g. 2027/2028 Academic Session"
                  className="input-field"
                  value={yearName}
                  onChange={(e) => setYearName(e.target.value)}
                />
              </div>
              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Session Code</label>
                <input
                  id="year-code-input"
                  required
                  placeholder="e.g. 2027-2028"
                  className="input-field"
                  value={yearCode}
                  onChange={(e) => setYearCode(e.target.value)}
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Start Date</label>
                  <input
                    id="year-start-input"
                    type="date"
                    required
                    className="input-field"
                    value={yearStart}
                    onChange={(e) => setYearStart(e.target.value)}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>End Date</label>
                  <input
                    id="year-end-input"
                    type="date"
                    required
                    className="input-field"
                    value={yearEnd}
                    onChange={(e) => setYearEnd(e.target.value)}
                  />
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <input
                  id="year-current-check"
                  type="checkbox"
                  checked={yearIsCurrent}
                  onChange={(e) => setYearIsCurrent(e.target.checked)}
                />
                <label style={{ fontSize: '0.85rem' }}>Set as Current Active Session</label>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
                <button type="button" onClick={() => { setIsYearModalOpen(false); setModalError(null); }} className="btn-secondary">
                  Cancel
                </button>
                <ReadOnlyGuard>
                <button id="submit-create-year-btn" type="submit" disabled={isSubmitting} className="btn-primary">
                  {isSubmitting ? 'Creating Session...' : 'Create Session'}
                </button>
                </ReadOnlyGuard>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: Create Term */}
      {isTermModalOpen && (
        <div style={{
          position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh',
          background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1rem'
        }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '440px', padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <h3 style={{ fontSize: '1.25rem', fontWeight: 700 }}>Add Term to Session</h3>

            {modalError && (
              <div id="modal-error-alert" className="modal-error-banner" role="alert" aria-live="assertive">
                <AlertCircle size={18} />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleCreateTerm} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Term Name</label>
                <input
                  id="term-name-input"
                  required
                  placeholder="e.g. Third Term"
                  className="input-field"
                  value={termName}
                  onChange={(e) => setTermName(e.target.value)}
                />
              </div>
              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Term Code</label>
                <input
                  id="term-code-input"
                  required
                  placeholder="e.g. TERM-3"
                  className="input-field"
                  value={termCode}
                  onChange={(e) => setTermCode(e.target.value)}
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Start Date</label>
                  <input
                    id="term-start-input"
                    type="date"
                    required
                    className="input-field"
                    value={termStart}
                    onChange={(e) => setTermStart(e.target.value)}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>End Date</label>
                  <input
                    id="term-end-input"
                    type="date"
                    required
                    className="input-field"
                    value={termEnd}
                    onChange={(e) => setTermEnd(e.target.value)}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
                <button type="button" onClick={() => { setIsTermModalOpen(false); setModalError(null); }} className="btn-secondary">
                  Cancel
                </button>
                <button id="submit-create-term-btn" type="submit" disabled={isSubmitting} className="btn-primary">
                  {isSubmitting ? 'Creating Term...' : 'Create Term'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: Create Class */}
      {isClassModalOpen && (
        <div style={{
          position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh',
          background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1rem'
        }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '440px', padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <h3 style={{ fontSize: '1.25rem', fontWeight: 700 }}>New Academic Class</h3>

            {modalError && (
              <div id="modal-error-alert" className="modal-error-banner" role="alert" aria-live="assertive">
                <AlertCircle size={18} />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleCreateClass} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Class Name</label>
                <input
                  id="class-name-input"
                  required
                  placeholder="e.g. Senior Secondary 3"
                  className="input-field"
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                />
              </div>
              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Class Code</label>
                <input
                  id="class-code-input"
                  required
                  placeholder="e.g. SS3"
                  className="input-field"
                  value={classCode}
                  onChange={(e) => setClassCode(e.target.value)}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
                <button type="button" onClick={() => { setIsClassModalOpen(false); setModalError(null); }} className="btn-secondary">
                  Cancel
                </button>
                <button id="submit-create-class-btn" type="submit" disabled={isSubmitting} className="btn-primary">
                  {isSubmitting ? 'Creating Class...' : 'Create Class'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: Create Arm */}
      {isArmModalOpen && (
        <div style={{
          position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh',
          background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1rem'
        }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '440px', padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <h3 style={{ fontSize: '1.25rem', fontWeight: 700 }}>Add Stream (Arm)</h3>

            {modalError && (
              <div id="modal-error-alert" className="modal-error-banner" role="alert" aria-live="assertive">
                <AlertCircle size={18} />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleCreateArm} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Arm Name</label>
                <input
                  id="arm-name-input"
                  required
                  placeholder="e.g. Diamond"
                  className="input-field"
                  value={armName}
                  onChange={(e) => setArmName(e.target.value)}
                />
              </div>
              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Arm Code</label>
                <input
                  id="arm-code-input"
                  required
                  placeholder="e.g. SS1-DIAMOND"
                  className="input-field"
                  value={armCode}
                  onChange={(e) => setArmCode(e.target.value)}
                />
              </div>
              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Capacity</label>
                <input
                  id="arm-capacity-input"
                  type="number"
                  min="1"
                  className="input-field"
                  value={armCapacity}
                  onChange={(e) => setArmCapacity(e.target.value)}
                />
              </div>
              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Assigned Campus</label>
                <select
                  id="arm-campus-select"
                  className="input-field"
                  value={armCampusId}
                  onChange={(e) => setArmCampusId(e.target.value)}
                >
                  <option value="">-- All Campuses --</option>
                  {campuses.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.code})
                    </option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
                <button type="button" onClick={() => { setIsArmModalOpen(false); setModalError(null); }} className="btn-secondary">
                  Cancel
                </button>
                <button id="submit-create-arm-btn" type="submit" disabled={isSubmitting} className="btn-primary">
                  {isSubmitting ? 'Creating Arm...' : 'Create Arm'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4B: Edit Class */}
      {editingClass && (
        <div style={{
          position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh',
          background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1rem'
        }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '440px', padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
            <h3 style={{ fontSize: '1.2rem', fontWeight: 700 }}>Edit Class — {editingClass.name}</h3>
            {modalError && (
              <div id="modal-error-alert" className="modal-error-banner" role="alert" aria-live="assertive">
                <AlertCircle size={18} />
                <span>{modalError}</span>
              </div>
            )}
            <form onSubmit={handleUpdateClass} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Class Name</label>
                <input id="edit-class-name-input" required className="input-field" value={editClassName} onChange={(e) => setEditClassName(e.target.value)} />
              </div>
              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Class Code</label>
                <input id="edit-class-code-input" required className="input-field" value={editClassCode} onChange={(e) => setEditClassCode(e.target.value)} />
              </div>
              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Display Order</label>
                <input id="edit-class-order-input" type="number" min="0" className="input-field" value={editClassOrder} onChange={(e) => setEditClassOrder(e.target.value)} />
              </div>
              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Status</label>
                <select id="edit-class-status-select" className="input-field" value={editClassStatus} onChange={(e) => setEditClassStatus(e.target.value as any)}>
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="INACTIVE">INACTIVE</option>
                  <option value="ARCHIVED">ARCHIVED</option>
                </select>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: '0.4rem' }}>
                <button type="button" onClick={() => setEditingClass(null)} className="btn-secondary" style={{ width: 'auto', padding: '0.5rem 0.9rem' }}>Cancel</button>
                <button type="submit" disabled={isSubmitting} className="btn-primary" style={{ width: 'auto', padding: '0.5rem 1rem' }}>
                  {isSubmitting ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4C: Edit Class Arm */}
      {editingArm && (
        <div style={{
          position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh',
          background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1rem'
        }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '440px', padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
            <h3 style={{ fontSize: '1.2rem', fontWeight: 700 }}>Edit Stream (Arm) — {editingArm.name}</h3>
            {modalError && (
              <div id="modal-error-alert" className="modal-error-banner" role="alert" aria-live="assertive">
                <AlertCircle size={18} />
                <span>{modalError}</span>
              </div>
            )}
            <form onSubmit={handleUpdateArm} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Arm Name</label>
                <input id="edit-arm-name-input" required className="input-field" value={editArmName} onChange={(e) => setEditArmName(e.target.value)} />
              </div>
              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Arm Code</label>
                <input id="edit-arm-code-input" required className="input-field" value={editArmCode} onChange={(e) => setEditArmCode(e.target.value)} />
              </div>
              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Capacity</label>
                <input id="edit-arm-capacity-input" type="number" min="1" className="input-field" value={editArmCapacity} onChange={(e) => setEditArmCapacity(e.target.value)} />
              </div>
              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Assigned Campus</label>
                <select id="edit-arm-campus-select" className="input-field" value={editArmCampusId} onChange={(e) => setEditArmCampusId(e.target.value)}>
                  <option value="">-- All Campuses --</option>
                  {campuses.map(c => (
                    <option key={c.id} value={c.id}>{c.name} ({c.code})</option>
                  ))}
                </select>
              </div>
              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Status</label>
                <select id="edit-arm-status-select" className="input-field" value={editArmStatus} onChange={(e) => setEditArmStatus(e.target.value as any)}>
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="INACTIVE">INACTIVE</option>
                  <option value="ARCHIVED">ARCHIVED</option>
                </select>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: '0.4rem' }}>
                <button type="button" onClick={() => setEditingArm(null)} className="btn-secondary" style={{ width: 'auto', padding: '0.5rem 0.9rem' }}>Cancel</button>
                <button type="submit" disabled={isSubmitting} className="btn-primary" style={{ width: 'auto', padding: '0.5rem 1rem' }}>
                  {isSubmitting ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4D: Confirm Hard Delete Class / Arm / Session / Term */}
      {deleteTarget && (
        <div style={{
          position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh',
          background: 'rgba(0,0,0,0.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1rem'
        }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '460px', padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <h3 style={{ fontSize: '1.15rem', fontWeight: 700, color: '#FCA5A5' }}>
              Delete {deleteTarget.type === 'CLASS' ? 'Class' : deleteTarget.type === 'ARM' ? 'Class Arm' : deleteTarget.type === 'YEAR' ? 'Academic Session' : 'Academic Term'} &mdash; {deleteTarget.name}
            </h3>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', margin: 0 }}>
              {deleteTarget.type === 'YEAR' || deleteTarget.type === 'TERM'
                ? 'Hard deletion is permitted only when this session/term is not current and has no linked terms, enrollments, gradebooks, attendance, or finance records.'
                : 'Hard deletion is permitted only when no student enrollments, arms, curriculum offerings, or academic records reference this item.'}
            </p>
            {modalError && (
              <div id="modal-error-alert" className="modal-error-banner" role="alert" aria-live="assertive">
                <AlertCircle size={18} />
                <span>{modalError}</span>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', flexWrap: 'wrap' }}>
              <button type="button" onClick={() => setDeleteTarget(null)} className="btn-secondary" style={{ width: 'auto', padding: '0.5rem 0.9rem' }}>
                Cancel
              </button>
              <button
                id="confirm-delete-class-arm-btn"
                type="button"
                disabled={isSubmitting}
                onClick={handleConfirmDelete}
                style={{
                  background: 'rgba(239, 68, 68, 0.25)',
                  border: '1px solid rgba(239, 68, 68, 0.6)',
                  color: '#FCA5A5',
                  borderRadius: '8px',
                  padding: '0.5rem 1rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                {isSubmitting ? 'Deleting...' : 'Confirm Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 4E: Edit Academic Session */}
      {editingYear && (
        <div style={{
          position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh',
          background: 'rgba(0,0,0,0.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1rem'
        }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '460px', padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ fontSize: '1.2rem', fontWeight: 700 }}>Edit Academic Session &mdash; {editingYear.name}</h3>
              <button onClick={() => setEditingYear(null)} style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}><X size={20} /></button>
            </div>
            {modalError && (
              <div id="modal-error-alert" className="modal-error-banner" role="alert" aria-live="assertive">
                <AlertCircle size={18} />
                <span>{modalError}</span>
              </div>
            )}
            <form onSubmit={handleUpdateYear} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              <div className="input-group">
                <label className="input-label">Session Name *</label>
                <input className="input-field" value={editYearName} onChange={(e) => setEditYearName(e.target.value)} required />
              </div>
              <div className="input-group">
                <label className="input-label">Session Code *</label>
                <input className="input-field" value={editYearCode} onChange={(e) => setEditYearCode(e.target.value)} required />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div className="input-group">
                  <label className="input-label">Start Date *</label>
                  <input type="date" className="input-field" value={editYearStart} onChange={(e) => setEditYearStart(e.target.value)} required />
                </div>
                <div className="input-group">
                  <label className="input-label">End Date *</label>
                  <input type="date" className="input-field" value={editYearEnd} onChange={(e) => setEditYearEnd(e.target.value)} required />
                </div>
              </div>
              <div className="input-group">
                <label className="input-label">Status</label>
                <select
                  className="input-field"
                  value={editYearStatus}
                  disabled={Boolean(editingYear.isCurrent)}
                  onChange={(e) => setEditYearStatus(e.target.value as 'ACTIVE' | 'INACTIVE' | 'ARCHIVED')}
                >
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="INACTIVE">INACTIVE</option>
                  <option value="ARCHIVED">ARCHIVED</option>
                </select>
                {editingYear.isCurrent && (
                  <p style={{ fontSize: '0.75rem', color: '#FDE68A', marginTop: '0.25rem' }}>
                    Current active session cannot be archived or deactivated.
                  </p>
                )}
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: '0.4rem' }}>
                <button type="button" onClick={() => setEditingYear(null)} className="btn-secondary" style={{ width: 'auto', padding: '0.5rem 0.9rem' }}>Cancel</button>
                <button id="save-edit-year-btn" type="submit" disabled={isSubmitting} className="btn-primary" style={{ width: 'auto', padding: '0.5rem 1rem' }}>
                  {isSubmitting ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4F: Edit Academic Term */}
      {editingTerm && (
        <div style={{
          position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh',
          background: 'rgba(0,0,0,0.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1rem'
        }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '460px', padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ fontSize: '1.2rem', fontWeight: 700 }}>Edit Academic Term &mdash; {editingTerm.name}</h3>
              <button onClick={() => setEditingTerm(null)} style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}><X size={20} /></button>
            </div>
            {modalError && (
              <div id="modal-error-alert" className="modal-error-banner" role="alert" aria-live="assertive">
                <AlertCircle size={18} />
                <span>{modalError}</span>
              </div>
            )}
            <form onSubmit={handleUpdateTerm} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              <div className="input-group">
                <label className="input-label">Term Name *</label>
                <input className="input-field" value={editTermName} onChange={(e) => setEditTermName(e.target.value)} required />
              </div>
              <div className="input-group">
                <label className="input-label">Term Code *</label>
                <input className="input-field" value={editTermCode} onChange={(e) => setEditTermCode(e.target.value)} required />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                <div className="input-group">
                  <label className="input-label">Start Date *</label>
                  <input type="date" className="input-field" value={editTermStart} onChange={(e) => setEditTermStart(e.target.value)} required />
                </div>
                <div className="input-group">
                  <label className="input-label">End Date *</label>
                  <input type="date" className="input-field" value={editTermEnd} onChange={(e) => setEditTermEnd(e.target.value)} required />
                </div>
              </div>
              <div className="input-group">
                <label className="input-label">Status</label>
                <select
                  className="input-field"
                  value={editTermStatus}
                  disabled={Boolean(editingTerm.isCurrent)}
                  onChange={(e) => setEditTermStatus(e.target.value as 'ACTIVE' | 'INACTIVE' | 'ARCHIVED')}
                >
                  <option value="ACTIVE" disabled={editingTerm.parentYearStatus !== 'ACTIVE'}>ACTIVE</option>
                  <option value="INACTIVE">INACTIVE</option>
                  <option value="ARCHIVED">ARCHIVED</option>
                </select>
                {editingTerm.isCurrent && (
                  <p style={{ fontSize: '0.75rem', color: '#FDE68A', marginTop: '0.25rem' }}>
                    Current active term cannot be archived or deactivated.
                  </p>
                )}
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: '0.4rem' }}>
                <button type="button" onClick={() => setEditingTerm(null)} className="btn-secondary" style={{ width: 'auto', padding: '0.5rem 0.9rem' }}>Cancel</button>
                <button id="save-edit-term-btn" type="submit" disabled={isSubmitting} className="btn-primary" style={{ width: 'auto', padding: '0.5rem 1rem' }}>
                  {isSubmitting ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4G: Confirm Archive / Reactivate Session or Term */}
      {archiveTarget && (
        <div style={{
          position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh',
          background: 'rgba(0,0,0,0.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1rem'
        }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '460px', padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <h3 style={{ fontSize: '1.15rem', fontWeight: 700, color: archiveTarget.nextStatus === 'ARCHIVED' ? '#FCD34D' : '#6EE7B7' }}>
              {archiveTarget.nextStatus === 'ARCHIVED' ? 'Archive' : 'Reactivate'} {archiveTarget.type === 'YEAR' ? 'Academic Session' : 'Academic Term'} &mdash; {archiveTarget.name}
            </h3>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', margin: 0 }}>
              {archiveTarget.nextStatus === 'ARCHIVED'
                ? 'Archiving preserves historical academic and financial records while preventing this item from being activated.'
                : 'Reactivating restores this item to ACTIVE status so it can be edited or activated.'}
            </p>
            {modalError && (
              <div id="modal-error-alert" className="modal-error-banner" role="alert" aria-live="assertive">
                <AlertCircle size={18} />
                <span>{modalError}</span>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', flexWrap: 'wrap' }}>
              <button type="button" onClick={() => setArchiveTarget(null)} className="btn-secondary" style={{ width: 'auto', padding: '0.5rem 0.9rem' }}>
                Cancel
              </button>
              <button
                id="confirm-archive-session-term-btn"
                type="button"
                disabled={isSubmitting}
                onClick={handleConfirmArchive}
                className="btn-primary"
                style={{ width: 'auto', padding: '0.5rem 1rem' }}
              >
                {isSubmitting ? 'Updating...' : archiveTarget.nextStatus === 'ARCHIVED' ? 'Confirm Archive' : 'Confirm Reactivate'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 5: Create Campus */}
      {isCampusModalOpen && (
        <div style={{
          position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh',
          background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1rem'
        }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '440px', padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <h3 style={{ fontSize: '1.25rem', fontWeight: 700 }}>New Campus</h3>

            {modalError && (
              <div id="modal-error-alert" className="modal-error-banner" role="alert" aria-live="assertive">
                <AlertCircle size={18} />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleCreateCampus} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Campus Name</label>
                <input
                  id="campus-name-input"
                  required
                  placeholder="e.g. West Campus"
                  className="input-field"
                  value={campusName}
                  onChange={(e) => setCampusName(e.target.value)}
                />
              </div>
              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Campus Code</label>
                <input
                  id="campus-code-input"
                  required
                  placeholder="e.g. WEST"
                  className="input-field"
                  value={campusCode}
                  onChange={(e) => setCampusCode(e.target.value.toUpperCase())}
                />
              </div>
              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Operational Status</label>
                <select
                  id="campus-status-select"
                  className="select-field"
                  value={campusStatus}
                  onChange={(e) => setCampusStatus(e.target.value as any)}
                >
                  <option value="ACTIVE">ACTIVE (Operational)</option>
                  <option value="INACTIVE">INACTIVE (Temporarily Closed)</option>
                  <option value="ARCHIVED">ARCHIVED (Decommissioned)</option>
                </select>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
                <button type="button" onClick={() => { setIsCampusModalOpen(false); setModalError(null); }} className="btn-secondary">
                  Cancel
                </button>
                <button id="submit-create-campus-btn" type="submit" disabled={isSubmitting} className="btn-primary">
                  {isSubmitting ? 'Creating Campus...' : 'Create Campus'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 5B: Edit Campus */}
      {isEditCampusModalOpen && (
        <div style={{
          position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh',
          background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1rem'
        }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '440px', padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ fontSize: '1.25rem', fontWeight: 700 }}>Edit Campus</h3>
              <button
                id="close-edit-campus-modal-btn"
                onClick={() => { setIsEditCampusModalOpen(false); setModalError(null); }}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
              >
                <X size={18} />
              </button>
            </div>

            {modalError && (
              <div id="edit-campus-error-alert" className="modal-error-banner" role="alert" aria-live="assertive">
                <AlertCircle size={18} />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleUpdateCampus} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Campus Name</label>
                <input
                  id="edit-campus-name-input"
                  required
                  placeholder="e.g. Hillview Campus"
                  className="input-field"
                  value={editCampusName}
                  onChange={(e) => setEditCampusName(e.target.value)}
                />
              </div>
              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Campus Code</label>
                <input
                  id="edit-campus-code-input"
                  required
                  placeholder="e.g. HVC"
                  className="input-field"
                  value={editCampusCode}
                  onChange={(e) => setEditCampusCode(e.target.value.toUpperCase())}
                />
              </div>
              <div>
                <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Operational Status</label>
                <select
                  id="edit-campus-status-select"
                  className="select-field"
                  value={editCampusStatus}
                  onChange={(e) => setEditCampusStatus(e.target.value as any)}
                >
                  <option value="ACTIVE">ACTIVE (Operational)</option>
                  <option value="INACTIVE">INACTIVE (Temporarily Closed)</option>
                  <option value="ARCHIVED">ARCHIVED (Decommissioned)</option>
                </select>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
                <button type="button" onClick={() => { setIsEditCampusModalOpen(false); setModalError(null); }} className="btn-secondary">
                  Cancel
                </button>
                <button id="submit-edit-campus-btn" type="submit" disabled={isSubmitting} className="btn-primary">
                  {isSubmitting ? 'Saving Changes...' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 5C: Campus Profile & Details Drawer */}
      {isCampusDetailOpen && (
        <div style={{
          position: 'fixed', inset: 0,
          background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1rem'
        }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '780px', maxHeight: '90vh', overflowY: 'auto', padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{
                  width: '44px',
                  height: '44px',
                  borderRadius: '10px',
                  background: 'rgba(59, 130, 246, 0.15)',
                  border: '1px solid rgba(59, 130, 246, 0.3)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}>
                  <MapPin size={24} color="#93C5FD" />
                </div>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <h3 id="campus-detail-name" style={{ fontSize: '1.3rem', fontWeight: 800 }}>
                      {activeDetailCampus?.name || 'Campus Details'}
                    </h3>
                    <span id="campus-detail-code" style={{ fontSize: '0.8rem', fontWeight: 700, fontFamily: 'monospace', background: 'rgba(255,255,255,0.08)', padding: '2px 8px', borderRadius: '4px' }}>
                      {activeDetailCampus?.code}
                    </span>
                    <span id="campus-detail-status" style={{
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: '999px',
                      background: (activeDetailCampus?.status || 'ACTIVE') === 'ACTIVE' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                      color: (activeDetailCampus?.status || 'ACTIVE') === 'ACTIVE' ? '#6EE7B7' : '#FCA5A5',
                      border: `1px solid ${(activeDetailCampus?.status || 'ACTIVE') === 'ACTIVE' ? 'rgba(16, 185, 129, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`
                    }}>
                      {activeDetailCampus?.status || 'ACTIVE'}
                    </span>
                  </div>
                  <p style={{ color: 'var(--text-secondary)', fontSize: '0.82rem', marginTop: '0.2rem' }}>
                    Authoritative campus profile and structural allocations.
                  </p>
                </div>
              </div>

              <button
                id="close-campus-detail-modal-btn"
                onClick={() => setIsCampusDetailOpen(false)}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', fontSize: '1.5rem', cursor: 'pointer', lineHeight: 1 }}
              >
                &times;
              </button>
            </div>

            {campusDetailError && (
              <div className="modal-error-banner" role="alert" aria-live="assertive">
                <AlertCircle size={18} />
                <span>{campusDetailError}</span>
              </div>
            )}

            {/* School-level institutional governance notice */}
            <div style={{
              background: 'rgba(59, 130, 246, 0.08)',
              border: '1px solid rgba(59, 130, 246, 0.25)',
              borderRadius: '8px',
              padding: '0.85rem 1rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.4rem',
              fontSize: '0.82rem'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#93C5FD', fontWeight: 700 }}>
                <Info size={16} />
                <span>Institutional Governance & Contact Scope</span>
              </div>
              <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
                This campus operates under the centralized charter of <strong>{availableSchools.find((s) => s.id === selectedSchoolId)?.name || activeWorkspace?.schoolName || 'this school'}</strong>. Institutional contact records and campus premises are governed under central school administration:
              </p>
              <div style={{ display: 'flex', gap: '1.5rem', flexWrap: 'wrap', marginTop: '0.25rem', color: 'var(--text-primary)', fontSize: '0.8rem' }}>
                <div>
                  <span style={{ color: 'var(--text-muted)' }}>School Address: </span>
                  <span style={{ fontWeight: 600 }}>{activeDetailCampus?.institutionalContact?.address || '—'}</span>
                </div>
                <div>
                  <span style={{ color: 'var(--text-muted)' }}>Phone: </span>
                  <span style={{ fontWeight: 600 }}>{activeDetailCampus?.institutionalContact?.phone || '—'}</span>
                </div>
                <div>
                  <span style={{ color: 'var(--text-muted)' }}>Email: </span>
                  <span style={{ fontWeight: 600 }}>{activeDetailCampus?.institutionalContact?.email || '—'}</span>
                </div>
              </div>
            </div>

            {/* Campus Leadership & Delegated Administration */}
            <div style={{
              background: 'rgba(210, 173, 54, 0.08)',
              border: '1px solid rgba(210, 173, 54, 0.25)',
              borderRadius: '8px',
              padding: '0.85rem 1rem',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '1rem',
              fontSize: '0.82rem'
            }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#FCD34D', fontWeight: 700 }}>
                  <Crown size={16} color="#FCD34D" />
                  <span>Campus Administrative Leadership</span>
                </div>
                <div style={{ marginTop: '0.35rem', color: 'var(--text-secondary)' }}>
                  {activeDetailCampus?.campusAdministrator ? (
                    <div>
                      <span id="detail-campus-admin-name" style={{ fontWeight: 700, color: 'var(--text-primary)', fontSize: '0.9rem' }}>
                        {activeDetailCampus.campusAdministrator.name}
                      </span>
                      <span style={{ color: 'var(--text-muted)', marginLeft: '0.5rem' }}>
                        ({activeDetailCampus.campusAdministrator.email})
                      </span>
                      <div style={{ fontSize: '0.75rem', color: '#D1D5DB', marginTop: '0.15rem' }}>
                        Delegated Campus Administrator &bull; Operational scope strictly confined to {activeDetailCampus.name}
                      </div>
                    </div>
                  ) : (
                    <div id="detail-campus-admin-name" style={{ color: 'var(--text-muted)' }}>
                      No designated Campus Administrator is currently appointed for this campus.
                    </div>
                  )}
                </div>
              </div>

              <button
                id="drawer-manage-access-btn"
                onClick={() => {
                  setIsCampusDetailOpen(false);
                  openCampusAccessModal(activeDetailCampus);
                }}
                className="btn-secondary"
                style={{ padding: '0.4rem 0.85rem', fontSize: '0.78rem', whiteSpace: 'nowrap' }}
              >
                <UserCheck size={14} />
                <span>{activeDetailCampus?.campusAdministrator ? 'Manage Access / Delegation' : 'Appoint Administrator'}</span>
              </button>
            </div>

            {/* Live Count Metrics */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(5, 1fr)',
              gap: '0.75rem',
              background: 'rgba(255, 255, 255, 0.02)',
              padding: '1rem',
              borderRadius: '8px',
              border: '1px solid var(--border-subtle)',
              textAlign: 'center'
            }}>
              <div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Streams (Arms)</div>
                <div id="detail-count-arms" style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--teal-accent)', marginTop: '0.2rem' }}>
                  {activeDetailCampus?._count?.classArms ?? activeDetailCampus?.classArms?.length ?? 0}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Students</div>
                <div id="detail-count-students" style={{ fontSize: '1.2rem', fontWeight: 800, color: '#93C5FD', marginTop: '0.2rem' }}>
                  {activeDetailCampus?._count?.enrollments ?? activeDetailCampus?._count?.students ?? 0}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Staff Members</div>
                <div id="detail-count-staff" style={{ fontSize: '1.2rem', fontWeight: 800, color: '#C084FC', marginTop: '0.2rem' }}>
                  {activeDetailCampus?._count?.primaryStaffProfiles ?? 0}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Venues</div>
                <div id="detail-count-venues" style={{ fontSize: '1.2rem', fontWeight: 800, color: '#FCD34D', marginTop: '0.2rem' }}>
                  {activeDetailCampus?._count?.classroomVenues ?? activeDetailCampus?.classroomVenues?.length ?? 0}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Restricted Users</div>
                <div id="detail-count-users" style={{ fontSize: '1.2rem', fontWeight: 800, color: 'var(--gold-glow)', marginTop: '0.2rem' }}>
                  {activeDetailCampus?._count?.userSchoolAccess ?? activeDetailCampus?.userSchoolAccess?.length ?? 0}
                </div>
              </div>
            </div>

            {/* Allocated Arms Section */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Layers size={16} color="var(--teal-accent)" />
                <h4 style={{ fontSize: '0.95rem', fontWeight: 700 }}>Curriculum Streams (Arms) at this Campus</h4>
              </div>
              {!activeDetailCampus?.classArms || activeDetailCampus.classArms.length === 0 ? (
                <div style={{ padding: '1rem', background: 'rgba(255, 255, 255, 0.02)', borderRadius: '6px', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  No curriculum arms assigned specifically to this campus.
                </div>
              ) : (
                <div style={{ maxHeight: '180px', overflowY: 'auto', border: '1px solid var(--border-subtle)', borderRadius: '6px' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem', textAlign: 'left' }}>
                    <thead style={{ background: 'rgba(255, 255, 255, 0.03)', color: 'var(--text-secondary)', borderBottom: '1px solid var(--border-subtle)' }}>
                      <tr>
                        <th style={{ padding: '0.5rem 0.75rem' }}>Class Grade Level</th>
                        <th style={{ padding: '0.5rem 0.75rem' }}>Stream (Arm) Name</th>
                        <th style={{ padding: '0.5rem 0.75rem' }}>Code</th>
                        <th style={{ padding: '0.5rem 0.75rem' }}>Capacity</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeDetailCampus.classArms.map((arm: any) => (
                        <tr key={arm.id} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.03)' }}>
                          <td style={{ padding: '0.5rem 0.75rem', fontWeight: 600 }}>{arm.class?.name || 'Class'}</td>
                          <td style={{ padding: '0.5rem 0.75rem', color: 'var(--teal-accent)', fontWeight: 600 }}>{arm.name}</td>
                          <td style={{ padding: '0.5rem 0.75rem', fontFamily: 'monospace' }}>{arm.code}</td>
                          <td style={{ padding: '0.5rem 0.75rem' }}>{arm.capacity || 35}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Assigned Users Section */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Users size={16} color="var(--gold-glow)" />
                  <h4 style={{ fontSize: '0.95rem', fontWeight: 700 }}>Campus-Restricted Administrators & Staff</h4>
                </div>
                <button
                  id="detail-open-access-modal-btn"
                  onClick={() => {
                    setIsCampusDetailOpen(false);
                    openCampusAccessModal(activeDetailCampus);
                  }}
                  className="btn-secondary"
                  style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem' }}
                >
                  <UserPlus size={13} />
                  <span>Manage Access</span>
                </button>
              </div>

              {!activeDetailCampus?.userSchoolAccess || activeDetailCampus.userSchoolAccess.length === 0 ? (
                <div style={{ padding: '1rem', background: 'rgba(255, 255, 255, 0.02)', borderRadius: '6px', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  No users are restricted strictly to this campus. General administrators possess school-wide scope.
                </div>
              ) : (
                <div style={{ maxHeight: '140px', overflowY: 'auto', border: '1px solid var(--border-subtle)', borderRadius: '6px' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem', textAlign: 'left' }}>
                    <thead style={{ background: 'rgba(255, 255, 255, 0.03)', color: 'var(--text-secondary)', borderBottom: '1px solid var(--border-subtle)' }}>
                      <tr>
                        <th style={{ padding: '0.5rem 0.75rem' }}>User / Email</th>
                        <th style={{ padding: '0.5rem 0.75rem' }}>Full Name</th>
                        <th style={{ padding: '0.5rem 0.75rem' }}>Operational Scope</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeDetailCampus.userSchoolAccess.map((acc: any) => (
                        <tr key={acc.id} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.03)' }}>
                          <td style={{ padding: '0.5rem 0.75rem', fontWeight: 600 }}>{acc.user?.email || 'User'}</td>
                          <td style={{ padding: '0.5rem 0.75rem' }}>{acc.user?.name || '—'}</td>
                          <td style={{ padding: '0.5rem 0.75rem' }}>
                            <span style={{ fontSize: '0.72rem', background: 'rgba(245, 158, 11, 0.15)', color: '#FCD34D', padding: '2px 6px', borderRadius: '4px' }}>
                              Campus Restricted ({activeDetailCampus.code})
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem', borderTop: '1px solid var(--border-subtle)', paddingTop: '1rem' }}>
              <button
                id="detail-edit-campus-btn"
                onClick={() => {
                  setIsCampusDetailOpen(false);
                  openEditCampusModal(activeDetailCampus);
                }}
                className="btn-secondary"
                style={{ padding: '0.45rem 1rem', fontSize: '0.85rem' }}
              >
                <Edit size={14} />
                <span>Edit Campus</span>
              </button>
              <button
                id="close-campus-detail-footer-btn"
                onClick={() => setIsCampusDetailOpen(false)}
                className="btn-primary"
                style={{ padding: '0.45rem 1.25rem', fontSize: '0.85rem' }}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 5D: Campus User Access Management Modal */}
      {isCampusAccessModalOpen && (
        <div style={{
          position: 'fixed', inset: 0,
          background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1rem'
        }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '640px', maxHeight: '90vh', overflowY: 'auto', padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '1rem' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <ShieldCheck size={22} color="var(--gold-glow)" />
                  <h3 style={{ fontSize: '1.25rem', fontWeight: 800 }}>
                    Manage Campus Scope: {accessCampus?.name} ({accessCampus?.code})
                  </h3>
                </div>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.82rem', marginTop: '0.25rem' }}>
                  Assign staff or administrators whose operational boundary is confined to this campus.
                </p>
              </div>

              <button
                id="close-access-modal-btn"
                onClick={() => setIsCampusAccessModalOpen(false)}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', fontSize: '1.5rem', cursor: 'pointer', lineHeight: 1 }}
              >
                &times;
              </button>
            </div>

            {accessModalError && (
              <div id="access-modal-error-alert" className="modal-error-banner" role="alert" aria-live="assertive">
                <AlertCircle size={18} />
                <span>{accessModalError}</span>
              </div>
            )}

            {/* Note regarding authorization and scope */}
            <div style={{
              background: 'rgba(245, 158, 11, 0.08)',
              border: '1px solid rgba(245, 158, 11, 0.25)',
              borderRadius: '8px',
              padding: '0.75rem 1rem',
              fontSize: '0.8rem',
              color: 'var(--text-secondary)'
            }}>
              <strong style={{ color: '#FCD34D' }}>Least-Privilege Security Boundaries:</strong>
              <span style={{ display: 'block', marginTop: '0.25rem' }}>
                Removing a user's campus assignment revokes their access to this specific campus without modifying their user account credentials or tenant membership. Removing a campus assignment does not automatically grant unrestricted school-wide access or access to other campuses.
              </span>
            </div>

            {/* Section 1: Assigned Users */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <h4 style={{ fontSize: '0.9rem', fontWeight: 700 }}>Currently Restricted to {accessCampus?.name}</h4>
              {accessUsersLoading ? (
                <div style={{ padding: '1rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem' }}>Loading access list...</div>
              ) : (
                (() => {
                  const assigned = campusEligibleUsers.filter(u => u.isAssignedToThisCampus);
                  if (assigned.length === 0) {
                    return (
                      <div style={{ padding: '1.25rem', background: 'rgba(255, 255, 255, 0.02)', borderRadius: '6px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                        No users currently have their operational scope restricted strictly to this campus.
                      </div>
                    );
                  }
                  return (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                      {assigned.map((u) => {
                        const targetId = u.userId || u.id;
                        return (
                          <div
                            key={targetId}
                            id={`assigned-user-row-${targetId}`}
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              background: 'rgba(255, 255, 255, 0.03)',
                              padding: '0.65rem 0.85rem',
                              borderRadius: '6px',
                              border: '1px solid var(--border-subtle)'
                            }}
                          >
                            <div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                                <span style={{ fontWeight: 600, fontSize: '0.85rem' }}>{u.name || u.email}</span>
                                {u.isCampusAdmin ? (
                                  <span
                                    id={`campus-admin-badge-${targetId}`}
                                    style={{
                                      fontSize: '0.68rem',
                                      fontWeight: 700,
                                      padding: '2px 6px',
                                      borderRadius: '4px',
                                      background: 'rgba(210, 173, 54, 0.2)',
                                      color: '#FCD34D',
                                      border: '1px solid rgba(210, 173, 54, 0.4)',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '0.25rem'
                                    }}
                                  >
                                    <Crown size={11} color="#FCD34D" />
                                    <span>Campus Administrator</span>
                                  </span>
                                ) : (
                                  <span
                                    style={{
                                      fontSize: '0.68rem',
                                      fontWeight: 600,
                                      padding: '2px 6px',
                                      borderRadius: '4px',
                                      background: 'rgba(255, 255, 255, 0.06)',
                                      color: 'var(--text-muted)',
                                      border: '1px solid var(--border-subtle)'
                                    }}
                                  >
                                    Campus Staff
                                  </span>
                                )}
                              </div>
                              <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginTop: '0.15rem' }}>
                                {u.email} &bull; {u.roles.join(', ') || 'Member'}
                              </div>
                            </div>
                            <button
                              id={`revoke-user-btn-${targetId}`}
                              onClick={() => handleRevokeCampusUser(targetId)}
                              disabled={isSubmitting}
                              className="btn-secondary"
                              style={{ padding: '0.35rem 0.65rem', fontSize: '0.75rem', color: '#FCA5A5', borderColor: 'rgba(239, 68, 68, 0.3)' }}
                            >
                              <Trash2 size={13} />
                              <span>Revoke Access</span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()
              )}
            </div>

            {/* Section 2: Appoint Administrator or Assign Staff */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', borderTop: '1px solid var(--border-subtle)', paddingTop: '1rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h4 style={{ fontSize: '0.9rem', fontWeight: 700 }}>Appoint Campus Administrator or Assign Staff</h4>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', fontSize: '0.8rem' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', cursor: 'pointer', color: selectedAssignRole === 'CAMPUS_ADMIN' ? '#FCD34D' : 'var(--text-muted)', fontWeight: selectedAssignRole === 'CAMPUS_ADMIN' ? 700 : 400 }}>
                    <input
                      type="radio"
                      name="campusRole"
                      value="CAMPUS_ADMIN"
                      checked={selectedAssignRole === 'CAMPUS_ADMIN'}
                      onChange={() => setSelectedAssignRole('CAMPUS_ADMIN')}
                    />
                    <span>Campus Administrator</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', cursor: 'pointer', color: selectedAssignRole === 'STAFF' ? '#93C5FD' : 'var(--text-muted)', fontWeight: selectedAssignRole === 'STAFF' ? 700 : 400 }}>
                    <input
                      type="radio"
                      name="campusRole"
                      value="STAFF"
                      checked={selectedAssignRole === 'STAFF'}
                      onChange={() => setSelectedAssignRole('STAFF')}
                    />
                    <span>Campus Staff</span>
                  </label>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <select
                  id="select-assign-user"
                  className="select-field"
                  value={selectedAssignUserId}
                  onChange={(e) => setSelectedAssignUserId(e.target.value)}
                  style={{ flex: 1, fontSize: '0.85rem' }}
                >
                  <option value="">-- Select school staff or user to assign --</option>
                  {campusEligibleUsers
                    .filter(u => !u.isAssignedToThisCampus)
                    .map((u) => {
                      const uid = u.userId || u.id;
                      const isCentralAdmin =
                        u.isCentralAdmin ||
                        u.isSchoolWide ||
                        u.roleCodes?.includes('SCHOOL_ADMIN') ||
                        u.roleCodes?.includes('TENANT_ADMIN') ||
                        u.roleCodes?.includes('SUPER_ADMIN') ||
                        u.roles?.some((r: string) => /admin/i.test(r) || /school/i.test(r) || /tenant/i.test(r)) ||
                        u.platformRole === 'SUPER_ADMIN';

                      return (
                        <option key={uid} value={uid} disabled={isCentralAdmin}>
                          {u.name || u.email} ({u.roles?.join(', ') || 'Member'}{isCentralAdmin ? ' — Central Administrator (Ineligible for Campus Scope)' : ''})
                        </option>
                      );
                    })}
                </select>
                <button
                  id="submit-assign-user-btn"
                  onClick={handleAssignCampusUser}
                  disabled={!selectedAssignUserId || isSubmitting}
                  className="btn-primary"
                  style={{ padding: '0.45rem 1rem', fontSize: '0.82rem', whiteSpace: 'nowrap' }}
                >
                  {selectedAssignRole === 'CAMPUS_ADMIN' ? (
                    <>
                      <Crown size={15} />
                      <span>Appoint Administrator</span>
                    </>
                  ) : (
                    <>
                      <UserPlus size={15} />
                      <span>Assign Staff</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
              <button
                id="close-access-footer-btn"
                onClick={() => setIsCampusAccessModalOpen(false)}
                className="btn-secondary"
                style={{ padding: '0.45rem 1rem', fontSize: '0.85rem' }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
      {/* MODAL: Class & Arm Roster (Step 5B) */}
      {isRosterModalOpen && (
        <div style={{
          position: 'fixed', inset: 0,
          background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1rem'
        }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '820px', maxHeight: '90vh', overflowY: 'auto', padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '1rem' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Users size={22} color="var(--teal-accent)" />
                  <h3 style={{ fontSize: '1.3rem', fontWeight: 800 }}>
                    {rosterClassName} {rosterArmName ? `— ${rosterArmName}` : '(All Streams)'} Roster
                  </h3>
                </div>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '0.25rem' }}>
                  Active enrolled students in this academic cohort.
                </p>
              </div>

              <button
                id="close-roster-modal-btn"
                onClick={() => setIsRosterModalOpen(false)}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', fontSize: '1.5rem', cursor: 'pointer', padding: '0.25rem', lineHeight: 1 }}
              >
                &times;
              </button>
            </div>

            {/* Filter controls */}
            <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', gap: '0.75rem', flex: 1, minWidth: '240px' }}>
                <input
                  id="roster-search-input"
                  type="text"
                  placeholder="Filter by student name or student number..."
                  value={rosterSearch}
                  onChange={(e) => {
                    setRosterSearch(e.target.value);
                    loadClassRoster(rosterClassId, rosterArmId || undefined, rosterYearId || undefined, e.target.value, 1, activeCampus ? activeCampus.id : undefined);
                  }}
                  style={{ width: '100%', padding: '0.5rem 0.75rem', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', fontSize: '0.85rem' }}
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Session:</span>
                <select
                  id="roster-session-select"
                  className="select-field"
                  value={rosterYearId}
                  onChange={(e) => {
                    setRosterYearId(e.target.value);
                    loadClassRoster(rosterClassId, rosterArmId || undefined, e.target.value || undefined, rosterSearch, 1, activeCampus ? activeCampus.id : undefined);
                  }}
                  style={{ padding: '0.4rem 0.75rem', fontSize: '0.85rem' }}
                >
                  {years.map(y => (
                    <option key={y.id} value={y.id}>{y.name} {y.isCurrent ? '(Current)' : ''}</option>
                  ))}
                </select>
              </div>
            </div>

            {rosterError && (
              <div className="modal-error-banner" role="alert" aria-live="assertive">
                <AlertCircle size={18} />
                <span>{rosterError}</span>
              </div>
            )}

            {/* Students Table */}
            {rosterLoading ? (
              <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>Loading roster...</div>
            ) : rosterData.items.length === 0 ? (
              <div style={{ padding: '2.5rem 1rem', textAlign: 'center', background: 'rgba(255, 255, 255, 0.02)', borderRadius: '10px', border: '1px dashed var(--border-subtle)' }}>
                <Users size={32} color="var(--text-muted)" style={{ margin: '0 auto 0.75rem' }} />
                <p style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>No active students currently enrolled in this class roster.</p>
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>
                      <th style={{ padding: '0.6rem 0.85rem' }}>Student Number</th>
                      <th style={{ padding: '0.6rem 0.85rem' }}>Legal Name</th>
                      <th style={{ padding: '0.6rem 0.85rem' }}>Gender</th>
                      <th style={{ padding: '0.6rem 0.85rem' }}>Stream (Arm)</th>
                      <th style={{ padding: '0.6rem 0.85rem' }}>Campus</th>
                      <th style={{ padding: '0.6rem 0.85rem' }}>Enrolled On</th>
                      <th style={{ padding: '0.6rem 0.85rem', textAlign: 'right' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rosterData.items.map((item: any) => (
                      <tr key={item.id} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
                        <td style={{ padding: '0.7rem 0.85rem', fontFamily: 'monospace', fontWeight: 700, color: '#FDE68A' }}>
                          {item.student.studentNumber}
                        </td>
                        <td style={{ padding: '0.7rem 0.85rem', fontWeight: 600 }}>
                          {item.student.firstName} {item.student.middleName || ''} {item.student.lastName}
                        </td>
                        <td style={{ padding: '0.7rem 0.85rem', color: 'var(--text-secondary)' }}>
                          {item.student.gender}
                        </td>
                        <td style={{ padding: '0.7rem 0.85rem', color: 'var(--teal-accent)' }}>
                          {item.classArm?.name || '—'}
                        </td>
                        <td style={{ padding: '0.7rem 0.85rem', color: 'var(--text-secondary)' }}>
                          {item.campus?.name || 'Main Campus'}
                        </td>
                        <td style={{ padding: '0.7rem 0.85rem', color: 'var(--text-secondary)' }}>
                          {new Date(item.enrollmentDate).toLocaleDateString()}
                        </td>
                        <td style={{ padding: '0.7rem 0.85rem', textAlign: 'right' }}>
                          <Link
                            href={`/dashboard/students/${item.student.id}?schoolId=${selectedSchoolId}`}
                            style={{
                              fontSize: '0.75rem',
                              fontWeight: 700,
                              padding: '0.25rem 0.6rem',
                              borderRadius: '4px',
                              background: 'rgba(20, 184, 166, 0.15)',
                              color: '#5EEAD4',
                              textDecoration: 'none'
                            }}
                          >
                            Profile
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.5rem', borderTop: '1px solid var(--border-subtle)', paddingTop: '1rem' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                Total: {rosterData.total} {rosterData.total === 1 ? 'student' : 'students'}
              </span>
              <button
                id="close-roster-footer-btn"
                onClick={() => setIsRosterModalOpen(false)}
                className="btn-secondary"
                style={{ padding: '0.45rem 1rem', fontSize: '0.85rem' }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
