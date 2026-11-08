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
  ArrowRight
} from 'lucide-react';

type TabType = 'students' | 'guardians';

function StudentsDirectoryContent() {
  const { user, workspaces, activeWorkspace, isLoading, isAuthenticated } = useAuth();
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

  // Guardian Form
  const [guardianFirstName, setGuardianFirstName] = useState('');
  const [guardianLastName, setGuardianLastName] = useState('');
  const [guardianEmail, setGuardianEmail] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');
  const [guardianAddress, setGuardianAddress] = useState('');
  const [guardianOccupation, setGuardianOccupation] = useState('');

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
      apiFetch<any[]>(`/api/v1/academics/classes?schoolId=${selectedSchoolId}`).then(res => {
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

          {activeTab === 'students' ? (
            <button id="register-student-btn" onClick={() => { setModalError(null); setIsStudentModalOpen(true); }} className="btn-primary" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.5rem 1rem' }}>
              <UserPlus size={16} />
              <span>Register Student</span>
            </button>
          ) : (
            <button id="create-guardian-btn" onClick={() => { setModalError(null); setIsGuardianModalOpen(true); }} className="btn-primary" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.5rem 1rem' }}>
              <UserPlus size={16} />
              <span>New Guardian</span>
            </button>
          )}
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
                </tr>
              </thead>
              <tbody>
                {guardians.map((g: any) => (
                  <tr key={g.id} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.05)', fontSize: '0.9rem' }}>
                    <td style={{ padding: '0.85rem 1rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                      {g.firstName} {g.lastName}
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
