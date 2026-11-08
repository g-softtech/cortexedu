'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth, TenantWorkspace } from '@/context/auth-context';
import { apiFetch } from '@/lib/api-client';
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
  BookOpen
} from 'lucide-react';

type TabType = 'years-terms' | 'classes-arms' | 'campuses';

export default function AcademicsPage() {
  const { user, workspaces, activeWorkspace, isLoading, isAuthenticated } = useAuth();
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
        setSelectedContextYearId(prev => prev || cur.id);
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
  const loadClassRoster = useCallback(async (classId: string, armId?: string, yearId?: string, search?: string, pageNum = 1) => {
    if (!selectedSchoolId || !classId) return;
    setRosterLoading(true);
    setRosterError(null);
    try {
      let url = `/api/v1/academics/classes/${classId}/roster?schoolId=${selectedSchoolId}&page=${pageNum}&pageSize=10`;
      if (armId) url += `&classArmId=${armId}`;
      if (yearId) url += `&academicYearId=${yearId}`;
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
    const curYear = years.find((y: any) => y.isCurrent) || years[0];
    const yrId = curYear ? curYear.id : '';
    setRosterYearId(yrId);
    setIsRosterModalOpen(true);
    loadClassRoster(c.id, arm ? arm.id : undefined, yrId, '', 1);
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
      loadAcademicsData();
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
      loadAcademicsData();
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
      loadAcademicsData();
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
          code: campusCode.trim(),
        }),
      });
      setIsCampusModalOpen(false);
      setModalError(null);
      setCampusName('');
      setCampusCode('');
      showToast('Campus created successfully!');
      loadAcademicsData();
    } catch (err: any) {
      setModalError(err.message || 'Failed to create campus');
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
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h3 style={{ fontSize: '1.2rem', fontWeight: 700 }}>Academic Sessions</h3>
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

              {years.length === 0 ? (
                <p style={{ color: 'var(--text-muted)' }}>No academic years configured for this school.</p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                  {years.map((y) => (
                    <div key={y.id} className="glass-panel" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                          <Calendar size={22} color={y.isCurrent ? '#F59E0B' : 'var(--text-secondary)'} />
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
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
                            </div>
                            <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                              {new Date(y.startDate).toLocaleDateString()} &ndash; {new Date(y.endDate).toLocaleDateString()}
                            </p>
                          </div>
                        </div>

                        <div style={{ display: 'flex', gap: '0.5rem' }}>
                          {!y.isCurrent && (
                            <button
                              id={`set-current-year-${y.code}`}
                              onClick={() => handleSetCurrentYear(y.id)}
                              className="btn-secondary"
                              style={{ padding: '0.35rem 0.75rem', fontSize: '0.75rem' }}
                            >
                              <Star size={14} />
                              <span>Set as Current</span>
                            </button>
                          )}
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
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: '0.75rem' }}>
                            {y.terms.map((t: any) => (
                              <div key={t.id} style={{
                                background: 'rgba(255, 255, 255, 0.04)',
                                border: t.isCurrent ? '1px solid var(--teal-primary)' : '1px solid var(--border-subtle)',
                                borderRadius: '8px',
                                padding: '0.75rem 1rem',
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center'
                              }}>
                                <div>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                                    <Clock size={14} color="var(--teal-accent)" />
                                    <span style={{ fontSize: '0.85rem', fontWeight: 700 }}>{t.name}</span>
                                    {t.isCurrent && (
                                      <span style={{ fontSize: '0.65rem', padding: '1px 5px', borderRadius: '4px', background: 'rgba(20, 184, 166, 0.25)', color: '#5EEAD4', fontWeight: 700 }}>
                                        ACTIVE
                                      </span>
                                    )}
                                  </div>
                                  <p style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                    {new Date(t.startDate).toLocaleDateString()} &ndash; {new Date(t.endDate).toLocaleDateString()}
                                  </p>
                                </div>

                                {!t.isCurrent && (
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
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: CLASSES & CLASS ARMS */}
          {activeTab === 'classes-arms' && (() => {
            const contextYear = years.find((y: any) => y.id === selectedContextYearId) || years.find((y: any) => y.isCurrent) || years[0];
            const activeTermInContext = contextYear?.terms?.find((t: any) => t.isCurrent) || contextYear?.terms?.[0];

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
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                      <span style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: 'var(--text-secondary)', fontWeight: 700, letterSpacing: '0.05em' }}>
                        Active Academic Context:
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

                      {activeTermInContext ? (
                        <span
                          id="active-context-term-pill"
                          style={{
                            fontSize: '0.8rem',
                            fontWeight: 700,
                            padding: '3px 9px',
                            borderRadius: '6px',
                            background: activeTermInContext.isCurrent ? 'rgba(20, 184, 166, 0.2)' : 'rgba(255, 255, 255, 0.08)',
                            color: activeTermInContext.isCurrent ? '#5EEAD4' : 'var(--text-primary)',
                            border: activeTermInContext.isCurrent ? '1px solid var(--teal-primary)' : '1px solid var(--border-subtle)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.35rem'
                          }}
                        >
                          <Clock size={13} color="var(--teal-accent)" />
                          <span>{activeTermInContext.name}</span>
                          {activeTermInContext.isCurrent ? (
                            <span style={{ fontSize: '0.65rem', padding: '1px 5px', borderRadius: '4px', background: 'rgba(20, 184, 166, 0.3)', color: '#CCFBF1', fontWeight: 800 }}>
                              ACTIVE TERM
                            </span>
                          ) : (
                            <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)' }}>
                              ({new Date(activeTermInContext.startDate).toLocaleDateString()} &ndash; {new Date(activeTermInContext.endDate).toLocaleDateString()})
                            </span>
                          )}
                        </span>
                      ) : contextYear ? (
                        <span style={{ fontSize: '0.75rem', color: '#FCA5A5', padding: '2px 8px', borderRadius: '4px', background: 'var(--danger-bg)', border: '1px solid var(--danger)' }}>
                          No Active Term Set
                        </span>
                      ) : null}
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
                        onChange={(e) => setSelectedContextYearId(e.target.value)}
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

                {classes.length === 0 ? (
                  <p style={{ color: 'var(--text-muted)' }}>No classes configured for this school.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                    {classes.map((c) => (
                      <div key={c.id} className="glass-panel" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                            <Layers size={22} color="var(--teal-accent)" />
                            <div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                <h4 style={{ fontSize: '1.15rem', fontWeight: 700 }}>{c.name}</h4>
                                <span style={{ fontSize: '0.75rem', background: 'rgba(255,255,255,0.08)', padding: '2px 6px', borderRadius: '4px' }}>
                                  Code: {c.code}
                                </span>
                              </div>
                              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Display Order: {c.displayOrder}</p>
                            </div>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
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
                              onClick={() => { setModalError(null); setArmClassId(c.id); setIsArmModalOpen(true); }}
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
                              <span>Term: <strong style={{ color: activeTermInContext ? '#5EEAD4' : 'var(--text-muted)' }}>{activeTermInContext ? activeTermInContext.name : 'No Term Active'}</strong></span>
                            </span>
                          </div>

                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', background: 'rgba(255, 255, 255, 0.05)', padding: '2px 8px', borderRadius: '4px' }}>
                              {c.arms?.length || 0} {c.arms?.length === 1 ? 'Stream' : 'Streams'} Configured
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
                                  background: 'rgba(255, 255, 255, 0.04)',
                                  border: '1px solid var(--border-subtle)',
                                  borderRadius: '8px',
                                  padding: '0.85rem 1rem',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: '0.6rem'
                                }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.5rem' }}>
                                    <div>
                                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                                        <Sparkles size={14} color="var(--gold-glow)" />
                                        <span style={{ fontSize: '0.9rem', fontWeight: 700 }}>{c.name} - {a.name}</span>
                                      </div>
                                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.2rem' }}>
                                        <span style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>Code: {a.code}</span>
                                        {a.capacity && (
                                          <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Cap: {a.capacity} seats</span>
                                        )}
                                      </div>
                                    </div>

                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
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
                                      background: 'rgba(217, 119, 6, 0.12)',
                                      color: '#FDE68A',
                                      border: '1px solid rgba(217, 119, 6, 0.25)',
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: '0.25rem'
                                    }}>
                                      <Calendar size={10} />
                                      {contextYear ? contextYear.name : 'No Session'}
                                    </span>

                                    {activeTermInContext && (
                                      <span style={{
                                        padding: '2px 6px',
                                        borderRadius: '4px',
                                        background: 'rgba(20, 184, 166, 0.12)',
                                        color: '#5EEAD4',
                                        border: '1px solid rgba(20, 184, 166, 0.25)',
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '0.25rem'
                                      }}>
                                        <Clock size={10} />
                                        {activeTermInContext.name}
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
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '1.25rem' }}>
                  {campuses.map((camp) => (
                    <div key={camp.id} className="glass-panel" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                        <div style={{
                          width: '40px',
                          height: '40px',
                          borderRadius: '10px',
                          background: 'rgba(59, 130, 246, 0.15)',
                          border: '1px solid rgba(59, 130, 246, 0.3)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center'
                        }}>
                          <MapPin size={20} color="#93C5FD" />
                        </div>
                        <div>
                          <h4 style={{ fontSize: '1.1rem', fontWeight: 700 }}>{camp.name}</h4>
                          <span style={{ fontSize: '0.75rem', background: 'rgba(255,255,255,0.08)', padding: '2px 6px', borderRadius: '4px' }}>
                            Code: {camp.code}
                          </span>
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: '1rem', marginTop: '0.5rem', paddingTop: '0.75rem', borderTop: '1px solid var(--border-subtle)', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                          <Layers size={14} color="var(--teal-accent)" />
                          <span>Arms: {camp._count?.classArms ?? 0}</span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                          <Users size={14} color="var(--gold-glow)" />
                          <span>User Access: {camp._count?.userSchoolAccess ?? 0}</span>
                        </div>
                      </div>
                    </div>
                  ))}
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
                <button id="submit-create-year-btn" type="submit" disabled={isSubmitting} className="btn-primary">
                  {isSubmitting ? 'Creating Session...' : 'Create Session'}
                </button>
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

      {/* MODAL 5: Create Campus */}
      {isCampusModalOpen && (
        <div style={{
          position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh',
          background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1rem'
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
                  onChange={(e) => setCampusCode(e.target.value)}
                />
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
                    loadClassRoster(rosterClassId, rosterArmId || undefined, rosterYearId || undefined, e.target.value, 1);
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
                    loadClassRoster(rosterClassId, rosterArmId || undefined, e.target.value || undefined, rosterSearch, 1);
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
