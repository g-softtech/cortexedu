'use client';

import React, { useState, useEffect, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useAuth, TenantWorkspace } from '@/context/auth-context';
import { apiFetch } from '@/lib/api-client';
import {
  Users,
  Shield,
  HeartHandshake,
  Calendar,
  MapPin,
  Phone,
  Mail,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  Link2,
  Trash2,
  Star,
  Layers,
  GraduationCap,
  ArrowRightLeft,
  LogOut,
  Clock,
  Sparkles,
  BookOpen,
  KeyRound,
  ShieldCheck,
  ShieldAlert,
} from 'lucide-react';

function StudentDetailContent() {
  const params = useParams();
  const searchParams = useSearchParams();
  const studentId = params.studentId as string;
  const querySchoolId = searchParams.get('schoolId');
  const { user, activeWorkspace, workspaces } = useAuth();
  const router = useRouter();

  const [student, setStudent] = useState<any>(null);
  const [enrollments, setEnrollments] = useState<any[]>([]);
  const [academicYears, setAcademicYears] = useState<any[]>([]);
  const [classes, setClasses] = useState<any[]>([]);
  const [campuses, setCampuses] = useState<any[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Link Guardian Modal
  const [isLinkModalOpen, setIsLinkModalOpen] = useState(false);
  const [linkModalMode, setLinkModalMode] = useState<'existing' | 'create'>('existing');
  const [guardianSearch, setGuardianSearch] = useState('');
  const [guardianResults, setGuardianResults] = useState<any[]>([]);
  const [selectedGuardianId, setSelectedGuardianId] = useState('');
  const [selectedGuardianObj, setSelectedGuardianObj] = useState<any>(null);
  const [newGuardianFirstName, setNewGuardianFirstName] = useState('');
  const [newGuardianLastName, setNewGuardianLastName] = useState('');
  const [newGuardianEmail, setNewGuardianEmail] = useState('');
  const [newGuardianPhone, setNewGuardianPhone] = useState('');
  const [newGuardianAddress, setNewGuardianAddress] = useState('');
  const [newGuardianOccupation, setNewGuardianOccupation] = useState('');
  const [relationship, setRelationship] = useState('GUARDIAN');
  const [isPrimary, setIsPrimary] = useState(false);
  const [isEmergencyContact, setIsEmergencyContact] = useState(false);

  // Enroll Modal
  const [isEnrollModalOpen, setIsEnrollModalOpen] = useState(false);
  const [enrollYearId, setEnrollYearId] = useState('');
  const [enrollClassId, setEnrollClassId] = useState('');
  const [enrollArmId, setEnrollArmId] = useState('');
  const [enrollCampusId, setEnrollCampusId] = useState('');
  const [enrollDate, setEnrollDate] = useState(new Date().toISOString().split('T')[0]);

  // Transfer Modal
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
  const [transferYearId, setTransferYearId] = useState('');
  const [transferClassId, setTransferClassId] = useState('');
  const [transferArmId, setTransferArmId] = useState('');
  const [transferCampusId, setTransferCampusId] = useState('');
  const [transferDate, setTransferDate] = useState(new Date().toISOString().split('T')[0]);
  const [transferReason, setTransferReason] = useState('');

  // Withdraw Modal
  const [isWithdrawModalOpen, setIsWithdrawModalOpen] = useState(false);
  const [withdrawDate, setWithdrawDate] = useState(new Date().toISOString().split('T')[0]);
  const [withdrawReason, setWithdrawReason] = useState('Relocation');
  const [withdrawNotes, setWithdrawNotes] = useState('');

  // Guardian Credential Authority Modal State
  const [isAuthorityModalOpen, setIsAuthorityModalOpen] = useState(false);
  const [selectedGuardianForAuthority, setSelectedGuardianForAuthority] = useState<any>(null);
  const [authorityAction, setAuthorityAction] = useState<'GRANT' | 'REVOKE'>('GRANT');
  const [selectedAuthorityBasis, setSelectedAuthorityBasis] = useState<string>('ENROLLMENT_AUTHORIZED_PARENT');
  const [revocationReason, setRevocationReason] = useState<string>('');
  const [isSubmittingAuthority, setIsSubmittingAuthority] = useState<boolean>(false);
  const [authorityModalError, setAuthorityModalError] = useState<string | null>(null);

  const schoolId = querySchoolId || activeWorkspace?.schoolId || (workspaces.find(w => w.type === 'TENANT') as TenantWorkspace | undefined)?.schools?.[0]?.schoolId;

  const loadStudentProfile = useCallback(async () => {
    if (!studentId || !schoolId) return;
    try {
      const res = await apiFetch<any>(`/api/v1/students/${studentId}?schoolId=${schoolId}`);
      if (res.success) {
        setStudent(res.data);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load student profile');
    }
  }, [studentId, schoolId]);

  const loadEnrollments = useCallback(async () => {
    if (!studentId || !schoolId) return;
    try {
      const res = await apiFetch<any>(`/api/v1/students/${studentId}/enrollments?schoolId=${schoolId}`);
      if (res.success) {
        setEnrollments(res.data || []);
      }
    } catch (err: any) {
      // ignore or log
    }
  }, [studentId, schoolId]);

  const loadAcademicsData = useCallback(async () => {
    if (!schoolId) return;
    try {
      const [yearsRes, classesRes, campusesRes] = await Promise.all([
        apiFetch<any[]>(`/api/v1/academics/years?schoolId=${schoolId}`),
        apiFetch<any[]>(`/api/v1/academics/classes?schoolId=${schoolId}&status=ACTIVE`),
        apiFetch<any[]>(`/api/v1/academics/campuses?schoolId=${schoolId}`),
      ]);
      setAcademicYears(yearsRes.data || []);
      setClasses(classesRes.data || []);
      setCampuses(campusesRes.data || []);

      const currentYear = (yearsRes.data || []).find((y: any) => y.isCurrent) || (yearsRes.data || [])[0];
      if (currentYear) {
        setEnrollYearId(currentYear.id);
        setTransferYearId(currentYear.id);
      }
    } catch (err: any) {
      // non-fatal
    }
  }, [schoolId]);

  useEffect(() => {
    const init = async () => {
      setLoading(true);
      setError(null);
      await Promise.all([loadStudentProfile(), loadEnrollments(), loadAcademicsData()]);
      setLoading(false);
    };
    init();
  }, [loadStudentProfile, loadEnrollments, loadAcademicsData]);

  const searchGuardians = async (query: string) => {
    setGuardianSearch(query);
    if (!schoolId) return;
    try {
      const res = await apiFetch<any>(`/api/v1/students/guardians/search?schoolId=${schoolId}&search=${encodeURIComponent(query)}`);
      if (res.success) {
        setGuardianResults(res.data.items || []);
      }
    } catch {
      // ignore
    }
  };

  const handleLinkGuardian = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);

    if (linkModalMode === 'create') {
      if (!newGuardianFirstName.trim() || !newGuardianLastName.trim()) {
        setModalError('First and last name are required for new guardian');
        return;
      }
      try {
        setIsSubmitting(true);
        // 1. Create guardian in school context
        const createRes = await apiFetch<any>(`/api/v1/students/guardians?schoolId=${schoolId}`, {
          method: 'POST',
          body: JSON.stringify({
            firstName: newGuardianFirstName.trim(),
            lastName: newGuardianLastName.trim(),
            email: newGuardianEmail.trim() || undefined,
            phone: newGuardianPhone.trim() || undefined,
            address: newGuardianAddress.trim() || undefined,
            occupation: newGuardianOccupation.trim() || undefined,
          }),
        });

        if (!createRes.success || !createRes.data) {
          throw new Error((createRes as any).error?.message || 'Failed to create new guardian');
        }

        const newGuardianId = createRes.data.id || (createRes.data as any).guardian?.id;

        // 2. Link newly created guardian
        const linkRes = await apiFetch<any>(`/api/v1/students/${studentId}/guardians/link?schoolId=${schoolId}`, {
          method: 'POST',
          body: JSON.stringify({
            guardianId: newGuardianId,
            relationship,
            isPrimary,
            isEmergencyContact,
          }),
        });

        if (linkRes.success) {
          setMessage('Guardian created and linked successfully');
          setIsLinkModalOpen(false);
          setModalError(null);
          setSelectedGuardianId('');
          setNewGuardianFirstName('');
          setNewGuardianLastName('');
          setNewGuardianEmail('');
          setNewGuardianPhone('');
          setNewGuardianAddress('');
          setNewGuardianOccupation('');
          loadStudentProfile();
          setTimeout(() => setMessage(null), 4000);
        }
      } catch (err: any) {
        setModalError(err.message || 'Failed to create and link guardian');
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (!selectedGuardianId) {
      setModalError('Please select a guardian to link');
      return;
    }

    try {
      setIsSubmitting(true);
      const res = await apiFetch<any>(`/api/v1/students/${studentId}/guardians/link?schoolId=${schoolId}`, {
        method: 'POST',
        body: JSON.stringify({
          guardianId: selectedGuardianId,
          relationship,
          isPrimary,
          isEmergencyContact,
        }),
      });

      if (res.success) {
        setMessage('Guardian linked successfully');
        setIsLinkModalOpen(false);
        setModalError(null);
        setSelectedGuardianId('');
        setSelectedGuardianObj(null);
        loadStudentProfile();
        setTimeout(() => setMessage(null), 4000);
      }
    } catch (err: any) {
      setModalError(err.message || 'Failed to link guardian');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUnlinkGuardian = async (guardianId: string) => {
    if (!confirm('Are you sure you want to unlink this guardian?')) return;
    try {
      setError(null);
      const res = await apiFetch<any>(`/api/v1/students/${studentId}/guardians/${guardianId}?schoolId=${schoolId}`, {
        method: 'DELETE',
      });
      if (res.success) {
        setMessage('Guardian unlinked successfully');
        loadStudentProfile();
        setTimeout(() => setMessage(null), 4000);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to unlink guardian');
    }
  };

  const handleExecuteAuthorityChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGuardianForAuthority || !studentId) return;
    setIsSubmittingAuthority(true);
    setAuthorityModalError(null);
    try {
      const res = await apiFetch<any>(
        `/api/v1/students/${studentId}/guardians/${selectedGuardianForAuthority.guardian.id}/authority?schoolId=${schoolId}`,
        {
          method: 'POST',
          body: JSON.stringify({
            grant: authorityAction === 'GRANT',
            authorityBasis: authorityAction === 'GRANT' ? selectedAuthorityBasis : undefined,
            revocationReason: authorityAction === 'REVOKE' ? revocationReason : undefined,
          }),
        }
      );
      if (res.success) {
        setMessage(
          authorityAction === 'GRANT'
            ? 'Guardian credential management authority successfully granted'
            : 'Guardian credential management authority successfully revoked'
        );
        setIsAuthorityModalOpen(false);
        setSelectedGuardianForAuthority(null);
        setRevocationReason('');
        loadStudentProfile();
        setTimeout(() => setMessage(null), 4000);
      } else {
        setAuthorityModalError(res.message || 'Failed to update credential authority');
      }
    } catch (err: any) {
      setAuthorityModalError(err.message || 'Error updating credential authority');
    } finally {
      setIsSubmittingAuthority(false);
    }
  };

  // Step 5B Handlers
  const handleEnrollStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    if (!enrollClassId) {
      setModalError('Please select a class');
      return;
    }
    try {
      setIsSubmitting(true);
      const res = await apiFetch<any>(`/api/v1/students/${studentId}/enrollments?schoolId=${schoolId}`, {
        method: 'POST',
        body: JSON.stringify({
          academicYearId: enrollYearId || undefined,
          classId: enrollClassId,
          classArmId: enrollArmId || undefined,
          campusId: enrollCampusId || undefined,
          enrollmentDate: enrollDate || undefined,
        }),
      });
      if (res.success) {
        setMessage('Student successfully placed in class');
        setIsEnrollModalOpen(false);
        setModalError(null);
        await Promise.all([loadStudentProfile(), loadEnrollments()]);
        setTimeout(() => setMessage(null), 4000);
      }
    } catch (err: any) {
      setModalError(err.message || 'Failed to enroll student');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleTransferStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    if (!transferClassId) {
      setModalError('Please select a destination class');
      return;
    }
    if (!transferCampusId) {
      setModalError('Please select a destination campus');
      return;
    }
    if (!transferReason.trim()) {
      setModalError('Please state a reason for this transfer');
      return;
    }
    try {
      setIsSubmitting(true);
      const res = await apiFetch<any>(`/api/v1/students/${studentId}/enrollments/transfer?schoolId=${schoolId}`, {
        method: 'POST',
        body: JSON.stringify({
          destinationAcademicYearId: transferYearId || undefined,
          destinationClassId: transferClassId,
          destinationClassArmId: transferArmId || undefined,
          destinationCampusId: transferCampusId || undefined,
          transferDate: transferDate || undefined,
          reason: transferReason,
        }),
      });
      if (res.success) {
        setMessage('Student transfer executed atomically');
        setIsTransferModalOpen(false);
        setModalError(null);
        setTransferReason('');
        await Promise.all([loadStudentProfile(), loadEnrollments()]);
        setTimeout(() => setMessage(null), 4000);
      }
    } catch (err: any) {
      setModalError(err.message || 'Failed to transfer student');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleWithdrawStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    try {
      setIsSubmitting(true);
      const res = await apiFetch<any>(`/api/v1/students/${studentId}/enrollments/withdraw?schoolId=${schoolId}`, {
        method: 'POST',
        body: JSON.stringify({
          exitDate: withdrawDate || undefined,
          reason: withdrawReason || undefined,
          notes: withdrawNotes || undefined,
        }),
      });
      if (res.success) {
        setMessage('Student withdrawn successfully');
        setIsWithdrawModalOpen(false);
        setModalError(null);
        setWithdrawReason('Relocation');
        setWithdrawNotes('');
        await Promise.all([loadStudentProfile(), loadEnrollments()]);
        setTimeout(() => setMessage(null), 4000);
      }
    } catch (err: any) {
      setModalError(err.message || 'Failed to withdraw student');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading) {
    return (
      <main style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <p style={{ color: 'var(--text-secondary)' }}>Loading student profile...</p>
      </main>
    );
  }

  if (error || !student) {
    return (
      <main style={{ minHeight: '100vh', padding: '2rem', maxWidth: '800px', margin: '0 auto' }}>
        <div role="alert" aria-live="assertive" style={{ background: 'var(--danger-bg)', border: '1px solid var(--danger)', color: 'var(--danger-text)', padding: '1.5rem', borderRadius: '12px' }}>
          <p style={{ fontWeight: 700 }}>{error || 'Student profile not found'}</p>
          <Link href={schoolId ? `/dashboard/students?schoolId=${schoolId}` : '/dashboard/students'} style={{ color: '#5EEAD4', display: 'inline-block', marginTop: '1rem' }}>
            &larr; Back to Student Directory
          </Link>
        </div>
      </main>
    );
  }

  const activeEnrollment = enrollments.find(e => e.status === 'ACTIVE');
  const availableArmsForEnrollClass = classes.find(c => c.id === enrollClassId)?.arms || [];
  const availableArmsForTransferClass = classes.find(c => c.id === transferClassId)?.arms || [];

  return (
    <main style={{ minHeight: '100vh', padding: '2rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '2rem', maxWidth: '1000px', margin: '0 auto' }}>
      {/* Back button and Header */}
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '1.25rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <Link id="back-to-directory-btn" href={schoolId ? `/dashboard/students?schoolId=${schoolId}` : '/dashboard/students'} style={{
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
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
              <h1 style={{ fontSize: '1.5rem', fontWeight: 800 }}>
                {student.firstName} {student.middleName ? `${student.middleName} ` : ''}{student.lastName}
              </h1>
              <span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '0.85rem', padding: '2px 8px', borderRadius: '4px', background: 'rgba(245, 158, 11, 0.2)', color: '#FDE68A', border: '1px solid rgba(245, 158, 11, 0.4)' }}>
                {student.studentNumber}
              </span>
              <span id="student-status-badge" style={{
                fontSize: '0.75rem',
                padding: '2px 8px',
                borderRadius: '4px',
                fontWeight: 700,
                background: student.status === 'ACTIVE' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                color: student.status === 'ACTIVE' ? '#6EE7B7' : '#FCA5A5',
                border: '1px solid currentColor'
              }}>
                {student.status}
              </span>
            </div>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '0.25rem' }}>
              Admission Date: {new Date(student.admissionDate).toLocaleDateString()} &bull; Campus Station: {student.currentCampus ? student.currentCampus.name : 'Unassigned'}
            </p>
          </div>
        </div>

        {/* Action button header shortcuts */}
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
          {!activeEnrollment && student.status === 'ACTIVE' && (
            <button
              id="open-enroll-modal-btn"
              onClick={() => {
                setModalError(null);
                setEnrollCampusId(student.currentCampusId || '');
                setIsEnrollModalOpen(true);
              }}
              className="btn-primary"
              style={{ fontSize: '0.85rem', padding: '0.5rem 1rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
            >
              <GraduationCap size={16} />
              <span>Enroll in Class</span>
            </button>
          )}

          {activeEnrollment && (
            <>
              <button
                id="open-transfer-modal-btn"
                onClick={() => {
                  setModalError(null);
                  setTransferClassId('');
                  setTransferArmId('');
                  setTransferCampusId(activeEnrollment.campusId || student.currentCampusId || '');
                  setTransferYearId(activeEnrollment.academicYearId);
                  setIsTransferModalOpen(true);
                }}
                style={{
                  background: 'rgba(245, 158, 11, 0.15)',
                  border: '1px solid var(--gold-primary)',
                  color: '#FDE68A',
                  borderRadius: '8px',
                  padding: '0.5rem 1rem',
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem'
                }}
              >
                <ArrowRightLeft size={16} />
                <span>Transfer Class / Campus</span>
              </button>

              <button
                id="open-withdraw-modal-btn"
                onClick={() => {
                  setModalError(null);
                  setIsWithdrawModalOpen(true);
                }}
                style={{
                  background: 'rgba(239, 68, 68, 0.12)',
                  border: '1px solid var(--danger)',
                  color: '#FCA5A5',
                  borderRadius: '8px',
                  padding: '0.5rem 1rem',
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem'
                }}
              >
                <LogOut size={16} />
                <span>Withdraw Student</span>
              </button>
            </>
          )}
        </div>
      </header>

      {/* Notifications */}
      {message && (
        <div style={{ background: 'rgba(16, 185, 129, 0.15)', border: '1px solid #10B981', color: '#6EE7B7', padding: '0.75rem 1.25rem', borderRadius: '10px', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <CheckCircle2 size={18} />
          <span>{message}</span>
        </div>
      )}

      {/* Active Academic Placement Card */}
      <section className="glass-panel" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <GraduationCap size={20} color="var(--gold-glow)" />
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700 }}>Current Academic Placement</h3>
          </div>
          {activeEnrollment ? (
            <span id="active-placement-status-pill" style={{
              fontSize: '0.75rem',
              fontWeight: 700,
              padding: '3px 10px',
              borderRadius: '9999px',
              background: 'rgba(16, 185, 129, 0.2)',
              color: '#6EE7B7',
              border: '1px solid #10B981',
              display: 'flex',
              alignItems: 'center',
              gap: '4px'
            }}>
              <CheckCircle2 size={12} /> ACTIVE ENROLLMENT
            </span>
          ) : (
            <span style={{ fontSize: '0.75rem', fontWeight: 700, padding: '3px 10px', borderRadius: '9999px', background: 'rgba(255, 255, 255, 0.08)', color: 'var(--text-secondary)' }}>
              NO ACTIVE PLACEMENT
            </span>
          )}
        </div>

        {activeEnrollment ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', background: 'rgba(15, 39, 68, 0.3)', padding: '1.25rem', borderRadius: '10px', border: '1px solid var(--border-subtle)' }}>
            <div>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Academic Session</span>
              <p id="active-session-name" style={{ fontSize: '1rem', fontWeight: 700, marginTop: '0.2rem' }}>{activeEnrollment.academicYear?.name || 'N/A'}</p>
            </div>
            <div>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Assigned Class</span>
              <p id="active-class-name" style={{ fontSize: '1rem', fontWeight: 700, marginTop: '0.2rem', color: 'var(--teal-accent)' }}>
                {activeEnrollment.class?.name || 'N/A'}
              </p>
            </div>
            <div>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Class Stream (Arm)</span>
              <p id="active-arm-name" style={{ fontSize: '1rem', fontWeight: 700, marginTop: '0.2rem' }}>
                {activeEnrollment.classArm?.name ? `${activeEnrollment.classArm.name}` : 'Unassigned Arm'}
              </p>
            </div>
            <div>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Campus Station</span>
              <p id="active-campus-name" style={{ fontSize: '1rem', fontWeight: 700, marginTop: '0.2rem' }}>
                {activeEnrollment.campus?.name || student.currentCampus?.name || 'Main Campus'}
              </p>
            </div>
            <div>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Placement Date</span>
              <p style={{ fontSize: '0.9rem', fontWeight: 600, marginTop: '0.2rem', color: 'var(--text-secondary)' }}>
                {new Date(activeEnrollment.enrollmentDate).toLocaleDateString()}
              </p>
            </div>
          </div>
        ) : (
          <div style={{ padding: '1.5rem', textAlign: 'center', background: 'rgba(255, 255, 255, 0.02)', borderRadius: '10px', border: '1px dashed var(--border-subtle)' }}>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
              {student.status === 'WITHDRAWN'
                ? 'This student is currently withdrawn and has no active academic placement.'
                : 'No active academic placement found for this student. Click "Enroll in Class" to place them in an academic session.'}
            </p>
          </div>
        )}
      </section>

      {/* Grid: Details & Guardians */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem' }}>
        {/* Personal Details Panel */}
        <section className="glass-panel" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.75rem' }}>
            <Users size={18} color="var(--gold-glow)" />
            <h3 style={{ fontSize: '1.05rem', fontWeight: 700 }}>Personal Information</h3>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', fontSize: '0.9rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Full Legal Name:</span>
              <span style={{ fontWeight: 600 }}>{student.firstName} {student.middleName || ''} {student.lastName}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Gender:</span>
              <span style={{ fontWeight: 600 }}>{student.gender}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Date of Birth:</span>
              <span style={{ fontWeight: 600 }}>{student.dateOfBirth ? new Date(student.dateOfBirth).toLocaleDateString() : 'Not provided'}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Nationality:</span>
              <span style={{ fontWeight: 600 }}>{student.nationality || 'Not provided'}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-secondary)' }}>Campus Station:</span>
              <span style={{ fontWeight: 600 }}>{student.currentCampus ? student.currentCampus.name : 'Unassigned'}</span>
            </div>
          </div>
        </section>

        {/* Linked Guardians Panel */}
        <section className="glass-panel" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.75rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <HeartHandshake size={18} color="var(--teal-primary)" />
              <h3 style={{ fontSize: '1.05rem', fontWeight: 700 }}>Linked Guardians</h3>
            </div>
            <button
              id="link-guardian-btn"
              onClick={() => {
                setModalError(null);
                setLinkModalMode('existing');
                setSelectedGuardianId('');
                setSelectedGuardianObj(null);
                setIsLinkModalOpen(true);
                searchGuardians('');
              }}
              style={{
                fontSize: '0.8rem',
                fontWeight: 700,
                padding: '0.35rem 0.75rem',
                borderRadius: '6px',
                background: 'rgba(20, 184, 166, 0.15)',
                color: '#5EEAD4',
                border: '1px solid rgba(20, 184, 166, 0.3)',
                cursor: 'pointer'
              }}
            >
              + Link Guardian
            </button>
          </div>

          {student.guardians?.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', padding: '1rem 0' }}>
              No guardians linked to this student record.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {student.guardians?.map((sg: any) => (
                <div key={sg.guardian.id} style={{
                  background: 'rgba(15, 39, 68, 0.4)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: '8px',
                  padding: '0.75rem 1rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center'
                }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <span style={{ fontWeight: 700, fontSize: '0.95rem' }}>
                        {sg.guardian.firstName} {sg.guardian.lastName}
                      </span>
                      <span style={{ fontSize: '0.7rem', padding: '1px 6px', borderRadius: '4px', background: 'rgba(245, 158, 11, 0.2)', color: '#FDE68A' }}>
                        {sg.relationship}
                      </span>
                      {sg.isPrimary && (
                        <span style={{ fontSize: '0.7rem', padding: '1px 6px', borderRadius: '4px', background: 'rgba(16, 185, 129, 0.2)', color: '#6EE7B7', display: 'flex', alignItems: 'center', gap: '2px' }}>
                          <Star size={10} /> Primary
                        </span>
                      )}
                    </div>
                    <div style={{ color: 'var(--text-secondary)', fontSize: '0.8rem', marginTop: '0.25rem' }}>
                      {sg.guardian.phone && <span>Phone: {sg.guardian.phone} </span>}
                      {sg.guardian.email && <span>&bull; Email: {sg.guardian.email}</span>}
                    </div>

                    {/* Step 4.4: Credential Management Authority Governance */}
                    <div style={{ marginTop: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      {sg.canManageCredentials ? (
                        <>
                          <span
                            id={`authority-badge-${sg.guardian.id}`}
                            style={{
                              fontSize: '0.72rem',
                              padding: '2px 8px',
                              borderRadius: '4px',
                              background: 'rgba(16, 185, 129, 0.2)',
                              color: '#6EE7B7',
                              border: '1px solid rgba(16, 185, 129, 0.4)',
                              fontWeight: 700,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                            }}
                          >
                            <ShieldCheck size={12} />
                            <span>
                              Credential Authority: Granted ({sg.authorityBasis === 'ENROLLMENT_AUTHORIZED_PARENT'
                                ? 'Parent/Custodian'
                                : sg.authorityBasis === 'COURT_ORDER_LEGAL_GUARDIAN'
                                ? 'Court Order'
                                : sg.authorityBasis || 'VERIFIED'})
                            </span>
                          </span>
                          {sg.grantedAt && (
                            <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                              &bull; Granted {new Date(sg.grantedAt).toLocaleDateString()}
                            </span>
                          )}
                          <button
                            type="button"
                            id={`revoke-authority-btn-${sg.guardian.id}`}
                            onClick={() => {
                              setSelectedGuardianForAuthority(sg);
                              setAuthorityAction('REVOKE');
                              setRevocationReason('');
                              setAuthorityModalError(null);
                              setIsAuthorityModalOpen(true);
                            }}
                            style={{
                              fontSize: '0.7rem',
                              padding: '2px 7px',
                              borderRadius: '4px',
                              background: 'rgba(239, 68, 68, 0.15)',
                              color: '#FCA5A5',
                              border: '1px solid rgba(239, 68, 68, 0.3)',
                              cursor: 'pointer',
                              fontWeight: 600,
                            }}
                          >
                            Revoke Authority
                          </button>
                        </>
                      ) : (
                        <>
                          <span
                            id={`authority-badge-${sg.guardian.id}`}
                            style={{
                              fontSize: '0.72rem',
                              padding: '2px 8px',
                              borderRadius: '4px',
                              background: 'rgba(245, 158, 11, 0.15)',
                              color: '#FCD34D',
                              border: '1px solid rgba(245, 158, 11, 0.3)',
                              fontWeight: 600,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                            }}
                          >
                            <ShieldAlert size={12} />
                            <span>Credential Authority: Not Granted</span>
                          </span>
                          {sg.revokedAt && (
                            <span style={{ fontSize: '0.7rem', color: '#FCA5A5' }}>
                              (Revoked: {sg.revocationReason || 'Administrative Action'})
                            </span>
                          )}
                          <button
                            type="button"
                            id={`grant-authority-btn-${sg.guardian.id}`}
                            onClick={() => {
                              setSelectedGuardianForAuthority(sg);
                              setAuthorityAction('GRANT');
                              setSelectedAuthorityBasis('ENROLLMENT_AUTHORIZED_PARENT');
                              setAuthorityModalError(null);
                              setIsAuthorityModalOpen(true);
                            }}
                            style={{
                              fontSize: '0.7rem',
                              padding: '2px 8px',
                              borderRadius: '4px',
                              background: 'rgba(20, 184, 166, 0.2)',
                              color: '#5EEAD4',
                              border: '1px solid rgba(20, 184, 166, 0.4)',
                              cursor: 'pointer',
                              fontWeight: 600,
                            }}
                          >
                            Grant Authority
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  <button
                    onClick={() => handleUnlinkGuardian(sg.guardian.id)}
                    style={{ background: 'transparent', border: 'none', color: '#F87171', cursor: 'pointer', padding: '4px' }}
                    title="Unlink guardian"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Enrollment History & Lifecycle Timeline */}
      <section className="glass-panel" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Layers size={20} color="var(--teal-accent)" />
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700 }}>Enrollment History & Lifecycle Log</h3>
          </div>
          <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
            {enrollments.length} {enrollments.length === 1 ? 'record' : 'records'}
          </span>
        </div>

        {enrollments.length === 0 ? (
          <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', padding: '1.5rem 0', textAlign: 'center' }}>
            No enrollment lifecycle records found for this student.
          </p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-secondary)', fontSize: '0.75rem', textTransform: 'uppercase' }}>
                  <th style={{ padding: '0.75rem 1rem' }}>Session</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Class & Stream</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Campus</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Status</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Effective Date</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Exit Info</th>
                </tr>
              </thead>
              <tbody>
                {enrollments.map((en: any) => (
                  <tr key={en.id} style={{ borderBottom: '1px solid rgba(255, 255, 255, 0.05)' }}>
                    <td style={{ padding: '0.85rem 1rem', fontWeight: 600 }}>{en.academicYear?.name}</td>
                    <td style={{ padding: '0.85rem 1rem' }}>
                      <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{en.class?.name}</span>
                      {en.classArm && (
                        <span style={{ marginLeft: '0.4rem', color: 'var(--teal-accent)', fontSize: '0.8rem' }}>
                          ({en.classArm.name})
                        </span>
                      )}
                    </td>
                    <td style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>
                      {en.campus?.name || 'N/A'}
                    </td>
                    <td style={{ padding: '0.85rem 1rem' }}>
                      <span style={{
                        fontSize: '0.75rem',
                        padding: '2px 8px',
                        borderRadius: '4px',
                        fontWeight: 700,
                        background:
                          en.status === 'ACTIVE'
                            ? 'rgba(16, 185, 129, 0.15)'
                            : en.status === 'TRANSFERRED'
                            ? 'rgba(245, 158, 11, 0.15)'
                            : 'rgba(239, 68, 68, 0.15)',
                        color:
                          en.status === 'ACTIVE'
                            ? '#6EE7B7'
                            : en.status === 'TRANSFERRED'
                            ? '#FDE68A'
                            : '#FCA5A5',
                        border: '1px solid currentColor'
                      }}>
                        {en.status}
                      </span>
                    </td>
                    <td style={{ padding: '0.85rem 1rem', color: 'var(--text-secondary)' }}>
                      {new Date(en.enrollmentDate).toLocaleDateString()}
                    </td>
                    <td style={{ padding: '0.85rem 1rem', color: 'var(--text-muted)' }}>
                      {en.exitDate ? (
                        <div>
                          <span>{new Date(en.exitDate).toLocaleDateString()}</span>
                          {en.exitReason && (
                            <span style={{ display: 'block', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                              {en.exitReason}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span>&mdash;</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* MODAL 1: Enroll Student */}
      {isEnrollModalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0, 0, 0, 0.7)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: '1rem' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '480px', padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <h2 style={{ fontSize: '1.25rem', fontWeight: 800 }}>Enroll Student in Class</h2>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Assign academic session, class, stream, and campus station.
            </p>

            {modalError && (
              <div id="modal-error-alert" className="modal-error-banner" role="alert" aria-live="assertive">
                <AlertCircle size={18} />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleEnrollStudent} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Academic Session *</label>
                <select
                  id="enroll-session-select"
                  className="select-field"
                  required
                  value={enrollYearId}
                  onChange={e => setEnrollYearId(e.target.value)}
                  style={{ width: '100%' }}
                >
                  <option value="">-- Choose Session --</option>
                  {academicYears.map(y => (
                    <option key={y.id} value={y.id}>{y.name} {y.isCurrent ? '(Current)' : ''}</option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Class Level *</label>
                <select
                  id="enroll-class-select"
                  className="select-field"
                  required
                  value={enrollClassId}
                  onChange={e => {
                    setEnrollClassId(e.target.value);
                    setEnrollArmId('');
                  }}
                  style={{ width: '100%' }}
                >
                  <option value="">-- Choose Class --</option>
                  {classes.map(c => (
                    <option key={c.id} value={c.id}>{c.name} ({c.code})</option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Stream (Class Arm)</label>
                <select
                  id="enroll-arm-select"
                  className="select-field"
                  value={enrollArmId}
                  onChange={e => {
                    setEnrollArmId(e.target.value);
                    const arm = availableArmsForEnrollClass.find((a: any) => a.id === e.target.value);
                    if (arm?.campusId) {
                      setEnrollCampusId(arm.campusId);
                    }
                  }}
                  style={{ width: '100%' }}
                  disabled={!enrollClassId}
                >
                  <option value="">-- Unassigned Arm --</option>
                  {availableArmsForEnrollClass.map((a: any) => (
                    <option key={a.id} value={a.id}>{a.name} ({a.campus ? a.campus.name : 'All Campuses'})</option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Campus Station</label>
                <select
                  id="enroll-campus-select"
                  className="select-field"
                  value={enrollCampusId}
                  onChange={e => setEnrollCampusId(e.target.value)}
                  style={{ width: '100%' }}
                >
                  <option value="">-- Main / Unassigned Campus --</option>
                  {campuses.map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Effective Date *</label>
                <input
                  id="enroll-date-input"
                  type="date"
                  required
                  value={enrollDate}
                  onChange={e => setEnrollDate(e.target.value)}
                  style={{ width: '100%', padding: '0.6rem', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1rem' }}>
                <button type="button" onClick={() => { setIsEnrollModalOpen(false); setModalError(null); }} className="btn-secondary" style={{ padding: '0.6rem 1.25rem' }}>Cancel</button>
                <button id="submit-enroll-btn" type="submit" disabled={isSubmitting} className="btn-primary" style={{ padding: '0.6rem 1.25rem' }}>
                  {isSubmitting ? 'Enrolling...' : 'Confirm Enrollment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: Transfer Student */}
      {isTransferModalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0, 0, 0, 0.7)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: '1rem' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '500px', padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <h2 style={{ fontSize: '1.25rem', fontWeight: 800 }}>Transfer Class or Campus</h2>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Atomically transitions the current enrollment to TRANSFERRED and establishes new active placement.
            </p>

            {modalError && (
              <div id="modal-error-alert" className="modal-error-banner" role="alert" aria-live="assertive">
                <AlertCircle size={18} />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleTransferStudent} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div style={{ padding: '0.75rem', borderRadius: '8px', background: 'rgba(255, 255, 255, 0.04)', border: '1px solid var(--border-subtle)', fontSize: '0.85rem' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Current Placement: </span>
                <strong style={{ color: '#FDE68A' }}>
                  {activeEnrollment?.class?.name} {activeEnrollment?.classArm ? `(${activeEnrollment.classArm.name})` : ''} &bull; {activeEnrollment?.campus?.name || 'Main Campus'}
                </strong>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Destination Class *</label>
                <select
                  id="transfer-class-select"
                  className="select-field"
                  required
                  value={transferClassId}
                  onChange={e => {
                    setTransferClassId(e.target.value);
                    setTransferArmId('');
                  }}
                  style={{ width: '100%' }}
                >
                  <option value="">-- Select Destination Class --</option>
                  {classes.map(c => (
                    <option key={c.id} value={c.id}>{c.name} ({c.code})</option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Destination Stream (Arm)</label>
                <select
                  id="transfer-arm-select"
                  className="select-field"
                  value={transferArmId}
                  onChange={e => {
                    setTransferArmId(e.target.value);
                    const arm = availableArmsForTransferClass.find((a: any) => a.id === e.target.value);
                    if (arm?.campusId) {
                      setTransferCampusId(arm.campusId);
                    }
                  }}
                  style={{ width: '100%' }}
                  disabled={!transferClassId}
                >
                  <option value="">-- Unassigned Arm --</option>
                  {availableArmsForTransferClass.map((a: any) => (
                    <option key={a.id} value={a.id}>{a.name} ({a.campus ? a.campus.name : 'All Campuses'})</option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Destination Campus</label>
                <select
                  id="transfer-campus-select"
                  className="select-field"
                  value={transferCampusId}
                  onChange={e => setTransferCampusId(e.target.value)}
                  style={{ width: '100%' }}
                >
                  <option value="">-- Main / Unassigned Campus --</option>
                  {campuses.map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Transfer Date *</label>
                <input
                  id="transfer-date-input"
                  type="date"
                  required
                  value={transferDate}
                  onChange={e => setTransferDate(e.target.value)}
                  style={{ width: '100%', padding: '0.6rem', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Reason for Transfer *</label>
                <input
                  id="transfer-reason-input"
                  type="text"
                  required
                  placeholder="e.g. Academic reclassification, stream balancing..."
                  value={transferReason}
                  onChange={e => setTransferReason(e.target.value)}
                  style={{ width: '100%', padding: '0.6rem', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1rem' }}>
                <button type="button" onClick={() => { setIsTransferModalOpen(false); setModalError(null); }} className="btn-secondary" style={{ padding: '0.6rem 1.25rem' }}>Cancel</button>
                <button id="submit-transfer-btn" type="submit" disabled={isSubmitting} className="btn-primary" style={{ padding: '0.6rem 1.25rem' }}>
                  {isSubmitting ? 'Transferring...' : 'Execute Transfer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: Withdraw Student */}
      {isWithdrawModalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0, 0, 0, 0.7)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: '1rem' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '480px', padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <h2 style={{ fontSize: '1.25rem', fontWeight: 800, color: '#FCA5A5' }}>Withdraw Student</h2>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Withdrawing sets student status to WITHDRAWN, closes the active enrollment record, and removes the student from active class rosters. History remains fully auditable.
            </p>

            {modalError && (
              <div id="modal-error-alert" className="modal-error-banner" role="alert" aria-live="assertive">
                <AlertCircle size={18} />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleWithdrawStudent} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Exit Date *</label>
                <input
                  id="withdraw-date-input"
                  type="date"
                  required
                  value={withdrawDate}
                  onChange={e => setWithdrawDate(e.target.value)}
                  style={{ width: '100%', padding: '0.6rem', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Withdrawal Reason *</label>
                <select
                  id="withdraw-reason-select"
                  className="select-field"
                  value={withdrawReason}
                  onChange={e => setWithdrawReason(e.target.value)}
                  style={{ width: '100%' }}
                >
                  <option value="Relocation">Family Relocation</option>
                  <option value="Financial">Financial Circumstances</option>
                  <option value="Transfer to Other Institution">Transfer to Other Institution</option>
                  <option value="Medical">Medical Grounds</option>
                  <option value="Personal / Disciplinary">Personal / Other</option>
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Administrative Notes</label>
                <textarea
                  id="withdraw-notes-input"
                  rows={3}
                  placeholder="Additional context or documentation notes..."
                  value={withdrawNotes}
                  onChange={e => setWithdrawNotes(e.target.value)}
                  style={{ width: '100%', padding: '0.6rem', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)', resize: 'vertical' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1rem' }}>
                <button type="button" onClick={() => { setIsWithdrawModalOpen(false); setModalError(null); }} className="btn-secondary" style={{ padding: '0.6rem 1.25rem' }}>Cancel</button>
                <button
                  id="submit-withdraw-btn"
                  type="submit"
                  disabled={isSubmitting}
                  style={{
                    background: 'var(--danger)',
                    color: '#FFFFFF',
                    border: 'none',
                    borderRadius: '8px',
                    padding: '0.6rem 1.25rem',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  {isSubmitting ? 'Processing...' : 'Confirm Withdrawal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Link Guardian */}
      {isLinkModalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0, 0, 0, 0.7)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: '1rem' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '520px', padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 800 }}>Link Guardian to Student</h2>
            </div>

            {/* Mode Toggle Tabs */}
            <div style={{ display: 'flex', gap: '0.5rem', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '0.5rem' }}>
              <button
                type="button"
                id="tab-link-existing-guardian"
                onClick={() => { setLinkModalMode('existing'); setModalError(null); searchGuardians(guardianSearch); }}
                style={{
                  padding: '0.45rem 0.9rem',
                  borderRadius: '6px',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  background: linkModalMode === 'existing' ? 'var(--teal-primary)' : 'transparent',
                  color: linkModalMode === 'existing' ? '#000' : 'var(--text-secondary)',
                  border: 'none',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                Select Existing Guardian
              </button>
              <button
                type="button"
                id="tab-create-new-guardian"
                onClick={() => { setLinkModalMode('create'); setModalError(null); }}
                style={{
                  padding: '0.45rem 0.9rem',
                  borderRadius: '6px',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  background: linkModalMode === 'create' ? 'var(--teal-primary)' : 'transparent',
                  color: linkModalMode === 'create' ? '#000' : 'var(--text-secondary)',
                  border: 'none',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                + Create New Guardian
              </button>
            </div>

            {/* Modal Error Alert */}
            {modalError && (
              <div id="modal-error-alert" className="modal-error-banner" role="alert" aria-live="assertive">
                <AlertCircle size={18} />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleLinkGuardian} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {linkModalMode === 'existing' ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  {selectedGuardianObj ? (
                    <div>
                      <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Selected Guardian *</label>
                      <div
                        id="selected-guardian-card"
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '0.75rem 1rem',
                          background: 'rgba(20, 184, 166, 0.12)',
                          border: '1px solid rgba(20, 184, 166, 0.4)',
                          borderRadius: '8px',
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 700, color: '#5EEAD4', fontSize: '0.9rem' }}>
                            {selectedGuardianObj.firstName} {selectedGuardianObj.lastName}
                          </div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: '2px' }}>
                            {selectedGuardianObj.phone || selectedGuardianObj.email || 'No contact details'}
                          </div>
                        </div>
                        <button
                          type="button"
                          id="change-selected-guardian-btn"
                          onClick={() => {
                            setSelectedGuardianId('');
                            setSelectedGuardianObj(null);
                            searchGuardians('');
                          }}
                          style={{
                            background: 'rgba(255, 255, 255, 0.08)',
                            border: '1px solid var(--border-subtle)',
                            color: 'var(--text-primary)',
                            padding: '0.3rem 0.65rem',
                            borderRadius: '4px',
                            cursor: 'pointer',
                            fontSize: '0.75rem',
                            fontWeight: 600,
                          }}
                        >
                          Change
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div>
                      <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>
                        Search & Select Guardian *
                      </label>
                      <input
                        id="input-guardian-search"
                        type="text"
                        autoFocus
                        placeholder="Type name, phone, or email to filter..."
                        value={guardianSearch}
                        onChange={e => searchGuardians(e.target.value)}
                        style={{
                          width: '100%',
                          padding: '0.65rem 0.75rem',
                          borderRadius: '8px',
                          border: '1px solid var(--border-subtle)',
                          background: 'var(--bg-secondary)',
                          color: 'var(--text-primary)',
                          fontSize: '0.875rem',
                        }}
                      />
                      {/* Live matching results list */}
                      <div
                        id="guardian-search-results-list"
                        style={{
                          marginTop: '0.5rem',
                          maxHeight: '180px',
                          overflowY: 'auto',
                          borderRadius: '8px',
                          border: '1px solid var(--border-subtle)',
                          background: 'var(--bg-secondary)',
                          display: 'flex',
                          flexDirection: 'column',
                        }}
                      >
                        {guardianResults.length === 0 ? (
                          <div style={{ padding: '0.85rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                            {guardianSearch.trim()
                              ? `No guardians matching "${guardianSearch}".`
                              : 'No guardians found.'}
                          </div>
                        ) : (
                          guardianResults.map(g => (
                            <div
                              key={g.id}
                              className="guardian-option-row"
                              onClick={() => {
                                setSelectedGuardianId(g.id);
                                setSelectedGuardianObj(g);
                                setModalError(null);
                              }}
                              style={{
                                padding: '0.65rem 0.85rem',
                                borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
                                cursor: 'pointer',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                transition: 'background 0.1s ease',
                              }}
                              onMouseEnter={e => (e.currentTarget.style.background = 'rgba(20, 184, 166, 0.12)')}
                              onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                            >
                              <div>
                                <span style={{ fontWeight: 700, fontSize: '0.85rem', color: 'var(--text-primary)' }}>
                                  {g.firstName} {g.lastName}
                                </span>
                                <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginLeft: '0.5rem' }}>
                                  ({g.phone || g.email || 'No contact details'})
                                </span>
                              </div>
                              <span style={{ fontSize: '0.75rem', color: 'var(--teal-primary)', fontWeight: 600 }}>
                                Select &rarr;
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>First Name *</label>
                      <input
                        id="input-new-guardian-first-name"
                        type="text"
                        required={linkModalMode === 'create'}
                        value={newGuardianFirstName}
                        onChange={e => setNewGuardianFirstName(e.target.value)}
                        placeholder="e.g. Ibrahim"
                        style={{ width: '100%', padding: '0.6rem', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Last Name *</label>
                      <input
                        id="input-new-guardian-last-name"
                        type="text"
                        required={linkModalMode === 'create'}
                        value={newGuardianLastName}
                        onChange={e => setNewGuardianLastName(e.target.value)}
                        placeholder="e.g. Bello"
                        style={{ width: '100%', padding: '0.6rem', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                      />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Phone Number</label>
                      <input
                        id="input-new-guardian-phone"
                        type="tel"
                        value={newGuardianPhone}
                        onChange={e => setNewGuardianPhone(e.target.value)}
                        placeholder="+234..."
                        style={{ width: '100%', padding: '0.6rem', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                      />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Email Address</label>
                      <input
                        id="input-new-guardian-email"
                        type="email"
                        value={newGuardianEmail}
                        onChange={e => setNewGuardianEmail(e.target.value)}
                        placeholder="guardian@domain.com"
                        style={{ width: '100%', padding: '0.6rem', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                      />
                    </div>
                  </div>
                </>
              )}

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Relationship</label>
                <select className="select-field" value={relationship} onChange={e => setRelationship(e.target.value)} style={{ width: '100%' }}>
                  <option value="FATHER">Father</option>
                  <option value="MOTHER">Mother</option>
                  <option value="GUARDIAN">Guardian</option>
                  <option value="STEP_FATHER">Step Father</option>
                  <option value="STEP_MOTHER">Step Mother</option>
                  <option value="UNCLE">Uncle</option>
                  <option value="AUNT">Aunt</option>
                  <option value="SIBLING">Sibling</option>
                  <option value="OTHER">Other</option>
                </select>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', cursor: 'pointer' }}>
                  <input id="checkbox-primary" type="checkbox" checked={isPrimary} onChange={e => setIsPrimary(e.target.checked)} />
                  <span>Designate as Primary Guardian (Atomic single-primary rule)</span>
                </label>

                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', cursor: 'pointer' }}>
                  <input type="checkbox" checked={isEmergencyContact} onChange={e => setIsEmergencyContact(e.target.checked)} />
                  <span>Designate as Emergency Contact</span>
                </label>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1rem' }}>
                <button type="button" onClick={() => { setIsLinkModalOpen(false); setModalError(null); }} className="btn-secondary" style={{ padding: '0.6rem 1.25rem' }}>Cancel</button>
                <button id="submit-link-guardian-btn" type="submit" disabled={isSubmitting} className="btn-primary" style={{ padding: '0.6rem 1.25rem' }}>
                  {isSubmitting ? 'Processing...' : linkModalMode === 'create' ? 'Create & Link Guardian' : 'Link Guardian'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Grant / Revoke Credential Authority */}
      {isAuthorityModalOpen && selectedGuardianForAuthority && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0, 0, 0, 0.7)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 110, padding: '1rem' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '520px', padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <KeyRound size={20} color="var(--teal-primary)" />
              <h2 style={{ fontSize: '1.25rem', fontWeight: 800 }}>
                {authorityAction === 'GRANT' ? 'Grant Credential Management Authority' : 'Revoke Credential Management Authority'}
              </h2>
            </div>

            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', lineHeight: 1.5 }}>
              {authorityAction === 'GRANT'
                ? `Authorizes ${selectedGuardianForAuthority.guardian.firstName} ${selectedGuardianForAuthority.guardian.lastName} to manage credentials, generate activation slips, and perform password resets for ${student.firstName} ${student.lastName} under verified legal custody.`
                : `Revokes credential management authority from ${selectedGuardianForAuthority.guardian.firstName} ${selectedGuardianForAuthority.guardian.lastName}. Under institutional security policy, this guardian will no longer be permitted to provision credentials or request student activation.`}
            </p>

            {authorityModalError && (
              <div className="modal-error-banner" role="alert" style={{ background: 'var(--danger-bg)', border: '1px solid var(--danger)', color: '#FCA5A5', padding: '0.75rem 1rem', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem' }}>
                <AlertCircle size={16} />
                <span>{authorityModalError}</span>
              </div>
            )}

            <form onSubmit={handleExecuteAuthorityChange} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {authorityAction === 'GRANT' ? (
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.4rem' }}>
                    Authority Basis (Legal Custody Provenance) *
                  </label>
                  <select
                    id="select-authority-basis"
                    className="select-field"
                    value={selectedAuthorityBasis}
                    onChange={(e) => setSelectedAuthorityBasis(e.target.value)}
                    style={{ width: '100%' }}
                  >
                    <option value="ENROLLMENT_AUTHORIZED_PARENT">Enrollment Authorized Parent / Custodian</option>
                    <option value="COURT_ORDER_LEGAL_GUARDIAN">Court Order / Verified Legal Guardian</option>
                    <option value="ADMINISTRATIVE_EXPLICIT_DELEGATION">Administrative Explicit Institutional Delegation</option>
                    <option value="POWER_OF_ATTORNEY_ON_FILE">Power of Attorney On File</option>
                  </select>
                  <p style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginTop: '0.35rem' }}>
                    Institutional security policy requires selecting an explicit legal authority basis before granting credential management authority.
                  </p>
                </div>
              ) : (
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.4rem' }}>
                    Revocation Reason (Audit Trail) *
                  </label>
                  <input
                    id="input-revocation-reason"
                    type="text"
                    required
                    placeholder="e.g. Parental custody modification, institutional policy review, legal dispute"
                    value={revocationReason}
                    onChange={(e) => setRevocationReason(e.target.value)}
                    style={{ width: '100%', padding: '0.6rem', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                  />
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1rem' }}>
                <button
                  type="button"
                  onClick={() => { setIsAuthorityModalOpen(false); setAuthorityModalError(null); }}
                  className="btn-secondary"
                  style={{ padding: '0.6rem 1.25rem' }}
                >
                  Cancel
                </button>
                <button
                  id="submit-authority-btn"
                  type="submit"
                  disabled={isSubmittingAuthority}
                  style={{
                    padding: '0.6rem 1.25rem',
                    background: authorityAction === 'GRANT' ? 'var(--teal-primary)' : 'var(--danger)',
                    color: authorityAction === 'GRANT' ? '#000' : '#fff',
                    border: 'none',
                    borderRadius: '8px',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  {isSubmittingAuthority
                    ? 'Processing...'
                    : authorityAction === 'GRANT'
                    ? 'Confirm Authority Grant'
                    : 'Confirm Revocation'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {student && <StudentPathwayPanel student={student} schoolId={schoolId || ''} />}
    </main>
  );
}

function StudentPathwayPanel({ student, schoolId }: { student: any; schoolId: string }) {
  const activeEnrollment = (student?.enrollments || []).find((e: any) => e.status === 'ACTIVE') || student?.enrollments?.[0] || null;
  const [groups, setGroups] = useState<Array<{ id: string; name: string; code: string; status: string }>>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [electives, setElectives] = useState<any[]>([]);
  const [selections, setSelections] = useState<any[]>([]);
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [transferReason, setTransferReason] = useState<string>('');
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const loadPathwayData = useCallback(async () => {
    if (!schoolId || !activeEnrollment?.id) return;
    try {
      const [grpRes, histRes, offRes, selRes] = await Promise.all([
        apiFetch<any[]>(`api/v1/class-curriculum/subject-groups?schoolId=${encodeURIComponent(schoolId)}`),
        apiFetch<any[]>(`api/v1/students/pathways/enrollments/${encodeURIComponent(activeEnrollment.id)}/history?schoolId=${encodeURIComponent(schoolId)}`),
        apiFetch<any>(
          `api/v1/class-curriculum/offerings?schoolId=${encodeURIComponent(schoolId)}&academicYearId=${encodeURIComponent(activeEnrollment.academicYearId)}&classId=${encodeURIComponent(activeEnrollment.classId)}&offeringType=ELECTIVE&status=ACTIVE`
        ),
        apiFetch<any[]>(`api/v1/students/pathways/enrollments/${encodeURIComponent(activeEnrollment.id)}/electives?schoolId=${encodeURIComponent(schoolId)}`),
      ]);
      if (grpRes.success && Array.isArray(grpRes.data)) {
        setGroups(grpRes.data.filter((g) => g.status === 'ACTIVE'));
      }
      if (histRes.success && Array.isArray(histRes.data)) {
        setHistory(histRes.data);
      }
      if (selRes.success && Array.isArray(selRes.data)) {
        setSelections(selRes.data);
      }
      const rawOfferings = Array.isArray(offRes.data) ? offRes.data : offRes.data?.items || [];
      setElectives(
        rawOfferings.filter(
          (o: any) => !o.subjectGroupId || o.subjectGroupId === activeEnrollment.subjectGroupId
        )
      );
    } catch {
      // ignore load errors
    }
  }, [schoolId, activeEnrollment?.id, activeEnrollment?.academicYearId, activeEnrollment?.classId, activeEnrollment?.subjectGroupId]);

  useEffect(() => {
    loadPathwayData();
  }, [loadPathwayData]);

  if (!activeEnrollment) return null;

  const currentGroup = groups.find((g) => g.id === activeEnrollment.subjectGroupId);

  const handleAssignPathway = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const res = await apiFetch(
        `api/v1/students/pathways/enrollments/${encodeURIComponent(activeEnrollment.id)}/assign`,
        {
          method: 'POST',
          body: JSON.stringify({
            schoolId,
            subjectGroupId: selectedGroupId || null,
            reason: transferReason.trim() || undefined,
          }),
        }
      );
      if (!res.success) {
        setMsg({ type: 'error', text: res.message || 'Failed to update academic pathway.' });
        return;
      }
      activeEnrollment.subjectGroupId = selectedGroupId || null;
      setShowTransferModal(false);
      setTransferReason('');
      setMsg({ type: 'success', text: 'Academic pathway updated.' });
      await loadPathwayData();
    } catch (err: any) {
      setMsg({ type: 'error', text: err?.message || 'Failed to update academic pathway.' });
    } finally {
      setBusy(false);
    }
  };

  const handleElectiveAction = async (offeringId: string, action: 'select' | 'drop') => {
    setBusy(true);
    setMsg(null);
    try {
      const path =
        action === 'select'
          ? `api/v1/students/pathways/enrollments/${encodeURIComponent(activeEnrollment.id)}/electives`
          : `api/v1/students/pathways/enrollments/${encodeURIComponent(activeEnrollment.id)}/electives/drop`;
      const res = await apiFetch(path, {
        method: 'POST',
        body: JSON.stringify({ schoolId, classSubjectOfferingId: offeringId }),
      });
      if (!res.success) {
        setMsg({ type: 'error', text: res.message || `Failed to ${action} elective.` });
        return;
      }
      setMsg({ type: 'success', text: action === 'select' ? 'Elective selected.' : 'Elective dropped.' });
      await loadPathwayData();
    } catch (err: any) {
      setMsg({ type: 'error', text: err?.message || `Failed to ${action} elective.` });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="glass-panel" style={{ padding: '1.25rem', marginTop: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>Academic Pathway & Electives</h3>
          <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
            Current Pathway: <strong>{currentGroup ? `${currentGroup.name} (${currentGroup.code})` : 'General Curriculum'}</strong>
          </div>
        </div>
        <button
          type="button"
          className="btn-secondary"
          onClick={() => {
            setSelectedGroupId(activeEnrollment.subjectGroupId || '');
            setShowTransferModal(true);
          }}
          style={{ width: 'auto', padding: '0.4rem 0.85rem', fontSize: '0.8rem' }}
        >
          Change Academic Pathway
        </button>
      </div>

      {msg && (
        <div style={{ fontSize: '0.82rem', color: msg.type === 'error' ? '#FCA5A5' : '#6EE7B7' }}>
          {msg.text}
        </div>
      )}

      <div>
        <div style={{ fontSize: '0.84rem', fontWeight: 600, marginBottom: '0.4rem' }}>Eligible Elective Offerings</div>
        {electives.length === 0 ? (
          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>No eligible elective offerings for this class and pathway.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            {electives.map((o: any) => {
              const activeSel = selections.find((s: any) => s.classSubjectOfferingId === o.id && s.status === 'ACTIVE');
              const droppedSel = !activeSel && selections.find((s: any) => s.classSubjectOfferingId === o.id && s.status === 'DROPPED');
              return (
                <div key={o.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.5rem 0.75rem', borderRadius: '8px', border: '1px solid var(--border-subtle)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span style={{ fontSize: '0.82rem' }}>{o.subject?.name || o.subjectId}</span>
                    {activeSel && <span className="chip chip-teal">ACTIVE</span>}
                    {droppedSel && <span className="chip chip-slate">DROPPED</span>}
                  </div>
                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    {!activeSel ? (
                      <button type="button" className="btn-secondary" disabled={busy} onClick={() => handleElectiveAction(o.id, 'select')} style={{ width: 'auto', padding: '0.25rem 0.6rem', fontSize: '0.75rem' }}>
                        Select
                      </button>
                    ) : (
                      <button type="button" className="btn-secondary" disabled={busy} onClick={() => handleElectiveAction(o.id, 'drop')} style={{ width: 'auto', padding: '0.25rem 0.6rem', fontSize: '0.75rem' }}>
                        Drop
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div>
        <div style={{ fontSize: '0.84rem', fontWeight: 600, marginBottom: '0.4rem' }}>Pathway History</div>
        {history.length === 0 ? (
          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>No pathway transfer history recorded.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            {history.map((h: any) => (
              <div key={h.id} style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                {new Date(h.effectiveFrom).toLocaleDateString()} — {h.previousSubjectGroupId || 'General'} → {h.subjectGroupId || 'General'} {h.reason ? `(${h.reason})` : ''}
              </div>
            ))}
          </div>
        )}
      </div>

      {showTransferModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(2,6,23,0.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 60, padding: '1rem' }}>
          <div className="glass-card" style={{ width: '100%', maxWidth: '440px', padding: '1.25rem' }}>
            <h4 style={{ margin: '0 0 0.75rem 0', fontSize: '1rem', fontWeight: 700 }}>Change Academic Pathway</h4>
            <form onSubmit={handleAssignPathway} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <select className="select-field" value={selectedGroupId} onChange={(e) => setSelectedGroupId(e.target.value)}>
                <option value="">General Curriculum (No Pathway)</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>{g.name} ({g.code})</option>
                ))}
              </select>
              <input className="input-field" placeholder="Reason for pathway change" value={transferReason} onChange={(e) => setTransferReason(e.target.value)} />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                <button type="button" className="btn-secondary" onClick={() => setShowTransferModal(false)}>Cancel</button>
                <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Saving...' : 'Confirm Change'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}

export default function StudentDetailPage() {
  return (
    <Suspense fallback={<div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>Loading student profile...</div>}>
      <StudentDetailContent />
    </Suspense>
  );
}
