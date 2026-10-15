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
  GraduationCap
} from 'lucide-react';

function StudentDetailContent() {
  const params = useParams();
  const searchParams = useSearchParams();
  const studentId = params.studentId as string;
  const querySchoolId = searchParams.get('schoolId');
  const { user, activeWorkspace, workspaces } = useAuth();
  const router = useRouter();

  const [student, setStudent] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Link Guardian Modal
  const [isLinkModalOpen, setIsLinkModalOpen] = useState(false);
  const [guardianSearch, setGuardianSearch] = useState('');
  const [guardianResults, setGuardianResults] = useState<any[]>([]);
  const [selectedGuardianId, setSelectedGuardianId] = useState('');
  const [relationship, setRelationship] = useState('GUARDIAN');
  const [isPrimary, setIsPrimary] = useState(false);
  const [isEmergencyContact, setIsEmergencyContact] = useState(false);

  const schoolId = querySchoolId || activeWorkspace?.schoolId || (workspaces.find(w => w.type === 'TENANT') as TenantWorkspace | undefined)?.schools?.[0]?.schoolId;

  const loadStudentProfile = useCallback(async () => {
    if (!studentId || !schoolId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<any>(`/api/v1/students/${studentId}?schoolId=${schoolId}`);
      if (res.success) {
        setStudent(res.data);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load student profile');
    } finally {
      setLoading(false);
    }
  }, [studentId, schoolId]);

  useEffect(() => {
    loadStudentProfile();
  }, [loadStudentProfile]);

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
        <div style={{ background: 'var(--danger-bg)', border: '1px solid var(--danger)', color: '#FCA5A5', padding: '1.5rem', borderRadius: '12px' }}>
          <p style={{ fontWeight: 700 }}>{error || 'Student profile not found'}</p>
          <Link href={schoolId ? `/dashboard/students?schoolId=${schoolId}` : '/dashboard/students'} style={{ color: '#5EEAD4', display: 'inline-block', marginTop: '1rem' }}>
            &larr; Back to Student Directory
          </Link>
        </div>
      </main>
    );
  }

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
              <span style={{ fontSize: '0.75rem', padding: '2px 8px', borderRadius: '4px', fontWeight: 700, background: student.status === 'ACTIVE' ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)', color: student.status === 'ACTIVE' ? '#6EE7B7' : '#FCA5A5', border: '1px solid currentColor' }}>
                {student.status}
              </span>
            </div>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: '0.25rem' }}>
              Admission Date: {new Date(student.admissionDate).toLocaleDateString()} &bull; Campus: {student.currentCampus ? student.currentCampus.name : 'Unassigned'}
            </p>
          </div>
        </div>
      </header>

      {/* Notifications */}
      {message && (
        <div style={{ background: 'rgba(16, 185, 129, 0.15)', border: '1px solid #10B981', color: '#6EE7B7', padding: '0.75rem 1.25rem', borderRadius: '10px', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <CheckCircle2 size={18} />
          <span>{message}</span>
        </div>
      )}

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
              onClick={() => { setIsLinkModalOpen(true); searchGuardians(''); }}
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

      {/* Sub-Phase 5B Academic Placement Notice */}
      <section className="glass-panel" style={{ padding: '1.25rem 1.5rem', background: 'rgba(15, 39, 68, 0.3)', border: '1px dashed var(--border-subtle)', borderRadius: '10px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <GraduationCap size={20} color="var(--gold-glow)" />
          <div>
            <h4 style={{ fontSize: '0.95rem', fontWeight: 700 }}>Academic Placement & Class Enrollment</h4>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Academic class assignment, stream allocation, and enrollment history tracking will be active in Sub-Phase 5B.
            </p>
          </div>
        </div>
      </section>

      {/* MODAL: Link Guardian */}
      {isLinkModalOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0, 0, 0, 0.7)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: '1rem' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: '480px', padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <h2 style={{ fontSize: '1.25rem', fontWeight: 800 }}>Link Guardian to Student</h2>

            {/* Modal Error Alert (Defect 3) */}
            {modalError && (
              <div id="modal-error-alert" className="modal-error-banner">
                <AlertCircle size={18} />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleLinkGuardian} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Search Existing Guardians</label>
                <input
                  type="text"
                  placeholder="Type name, phone, or email..."
                  value={guardianSearch}
                  onChange={e => searchGuardians(e.target.value)}
                  style={{ width: '100%', padding: '0.6rem', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>Select Guardian *</label>
                <select
                  id="select-guardian-id"
                  className="select-field"
                  required
                  value={selectedGuardianId}
                  onChange={e => setSelectedGuardianId(e.target.value)}
                  style={{ width: '100%' }}
                >
                  <option value="">-- Choose Guardian --</option>
                  {guardianResults.map(g => (
                    <option key={g.id} value={g.id}>
                      {g.firstName} {g.lastName} ({g.phone || g.email || 'No contact info'})
                    </option>
                  ))}
                </select>
              </div>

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
                  {isSubmitting ? 'Linking Guardian...' : 'Link Guardian'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}


export default function StudentDetailPage() {
  return (
    <Suspense fallback={<div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>Loading student profile...</div>}>
      <StudentDetailContent />
    </Suspense>
  );
}
