'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api-client';
import { buildSchoolApplicationPayload } from '@/components/platform/apply-form-helpers';
import {
  Building2,
  CheckCircle2,
  AlertCircle,
  ArrowLeft,
  Send,
  UserCheck,
  ShieldCheck,
} from 'lucide-react';

interface SubmitResult {
  applicationNumber: string;
  status: string;
  ackDeliveryStatus: 'SENT' | 'FAILED' | 'MANUAL_ONLY' | 'PENDING';
  message: string;
}

export default function ApplySchoolPage() {
  const [schoolName, setSchoolName] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [schoolType, setSchoolType] = useState('COMBINED');
  const [primaryCampusName, setPrimaryCampusName] = useState('Main Campus');
  const [estimatedStudentCount, setEstimatedStudentCount] = useState('');
  const [countryState, setCountryState] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');

  const [applicantFirstName, setApplicantFirstName] = useState('');
  const [applicantLastName, setApplicantLastName] = useState('');
  const [applicantEmail, setApplicantEmail] = useState('');
  const [applicantPhone, setApplicantPhone] = useState('');
  const [applicantRoleTitle, setApplicantRoleTitle] = useState('');
  const [applicantNotes, setApplicantNotes] = useState('');

  const [proposedAdminSameAsApplicant, setProposedAdminSameAsApplicant] = useState(false);
  const [proposedAdminFirstName, setProposedAdminFirstName] = useState('');
  const [proposedAdminLastName, setProposedAdminLastName] = useState('');
  const [proposedAdminEmail, setProposedAdminEmail] = useState('');
  const [proposedAdminPhone, setProposedAdminPhone] = useState('');

  const [honeypot, setHoneypot] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<SubmitResult | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);

    try {
      const payload = buildSchoolApplicationPayload({
        schoolName,
        organizationName,
        schoolType,
        primaryCampusName,
        estimatedStudentCount,
        countryState,
        websiteUrl,
        applicantFirstName,
        applicantLastName,
        applicantEmail,
        applicantPhone,
        applicantRoleTitle,
        applicantNotes,
        proposedAdminSameAsApplicant,
        proposedAdminFirstName,
        proposedAdminLastName,
        proposedAdminEmail,
        proposedAdminPhone,
        honeypot,
      });

      const res = await apiFetch<SubmitResult>('api/v1/public/school-applications', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      if (res.success && res.data) {
        setSubmitted(res.data);
      } else {
        setError(res.message || 'Unable to submit application.');
      }
    } catch (err: any) {
      setError(err.message || 'Unable to submit application.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main style={{ minHeight: '100vh', padding: '2rem 1rem', display: 'flex', justifyContent: 'center' }}>
      <div className="glass-panel" style={{ width: '100%', maxWidth: '760px', padding: '2rem', alignSelf: 'flex-start' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <Building2 size={24} style={{ color: 'var(--gold-glow)' }} />
            <div>
              <h1 style={{ fontSize: '1.4rem', fontWeight: 800, margin: 0 }}>Apply to Onboard Your School</h1>
              <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', margin: 0 }}>
                Submit your school profile for Platform Super Admin review and workspace provisioning.
              </p>
            </div>
          </div>
          <Link href="/login" className="btn-secondary" style={{ width: 'auto', display: 'inline-flex', alignItems: 'center', gap: '0.4rem', textDecoration: 'none', padding: '0.45rem 0.85rem', fontSize: '0.82rem' }}>
            <ArrowLeft size={14} />
            <span>Back to Login</span>
          </Link>
        </div>

        {submitted ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ padding: '1.15rem', borderRadius: '12px', background: 'rgba(16, 185, 129, 0.14)', border: '1px solid rgba(16, 185, 129, 0.4)', color: '#6EE7B7', display: 'flex', gap: '0.7rem', alignItems: 'flex-start' }}>
              <CheckCircle2 size={20} style={{ flexShrink: 0, marginTop: '2px' }} />
              <div style={{ fontSize: '0.9rem', lineHeight: 1.5 }}>
                <div style={{ fontWeight: 700, fontSize: '1rem' }}>Application Submitted — {submitted.applicationNumber}</div>
                <p style={{ margin: '0.35rem 0 0' }}>{submitted.message}</p>
                <p style={{ margin: '0.35rem 0 0', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  Status: <strong>{submitted.status}</strong> • Email Delivery: <strong>{submitted.ackDeliveryStatus}</strong>
                </p>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
              <Link href={`/apply/status?app=${encodeURIComponent(submitted.applicationNumber)}`} className="btn-primary" style={{ width: 'auto', textDecoration: 'none' }}>
                Go to Status Tracker
              </Link>
              <Link href="/login" className="btn-secondary" style={{ width: 'auto', textDecoration: 'none' }}>
                Return to Login
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            {error && (
              <div style={{ padding: '0.85rem', borderRadius: '10px', background: 'rgba(239, 68, 68, 0.14)', border: '1px solid rgba(239, 68, 68, 0.4)', color: '#FCA5A5', display: 'flex', gap: '0.5rem', alignItems: 'center', fontSize: '0.86rem' }}>
                <AlertCircle size={16} />
                <span>{error}</span>
              </div>
            )}

            {/* Hidden Anti-Bot Honeypot */}
            <div style={{ position: 'absolute', left: '-9999px', width: '1px', height: '1px', overflow: 'hidden' }} aria-hidden="true">
              <label htmlFor="website_hp">Leave this field blank</label>
              <input id="website_hp" name="website_hp" type="text" tabIndex={-1} autoComplete="off" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} />
            </div>

            <section style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <h2 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--gold-glow)', margin: 0 }}>1. School &amp; Primary Campus</h2>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.85rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.25rem' }}>School Name *</label>
                  <input id="apply-school-name" required minLength={2} maxLength={120} value={schoolName} onChange={(e) => setSchoolName(e.target.value)} className="form-input" placeholder="e.g. Oakridge International Academy" />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.25rem' }}>Organization / Trust Name (Optional)</label>
                  <input id="apply-org-name" maxLength={120} value={organizationName} onChange={(e) => setOrganizationName(e.target.value)} className="form-input" placeholder="Defaults to School Name" />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.25rem' }}>Primary Campus Name *</label>
                  <input id="apply-campus-name" required minLength={2} maxLength={120} value={primaryCampusName} onChange={(e) => setPrimaryCampusName(e.target.value)} className="form-input" />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.25rem' }}>Country / State *</label>
                  <input id="apply-country-state" required minLength={2} maxLength={120} value={countryState} onChange={(e) => setCountryState(e.target.value)} className="form-input" placeholder="e.g. Lagos, Nigeria" />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.25rem' }}>School Type</label>
                  <select id="apply-school-type" value={schoolType} onChange={(e) => setSchoolType(e.target.value)} className="form-input">
                    <option value="PRIMARY">Primary</option>
                    <option value="SECONDARY">Secondary</option>
                    <option value="COMBINED">Combined (K-12)</option>
                    <option value="OTHER">Other</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.25rem' }}>Estimated Student Count (Optional)</label>
                  <input id="apply-student-count" type="number" min={1} max={100000} value={estimatedStudentCount} onChange={(e) => setEstimatedStudentCount(e.target.value)} className="form-input" placeholder="e.g. 450" />
                </div>
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.25rem' }}>Website URL (Optional)</label>
                <input id="apply-website" maxLength={255} value={websiteUrl} onChange={(e) => setWebsiteUrl(e.target.value)} className="form-input" placeholder="https://..." />
              </div>
            </section>

            <section style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <h2 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--teal-glow, #2DD4BF)', margin: 0, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <UserCheck size={16} />
                <span>2. Applicant / Contact Person</span>
              </h2>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.85rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.25rem' }}>First Name *</label>
                  <input id="apply-applicant-first" required maxLength={80} value={applicantFirstName} onChange={(e) => setApplicantFirstName(e.target.value)} className="form-input" />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.25rem' }}>Last Name *</label>
                  <input id="apply-applicant-last" required maxLength={80} value={applicantLastName} onChange={(e) => setApplicantLastName(e.target.value)} className="form-input" />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.25rem' }}>Email Address *</label>
                  <input id="apply-applicant-email" type="email" required value={applicantEmail} onChange={(e) => setApplicantEmail(e.target.value)} className="form-input" />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.25rem' }}>Phone Number *</label>
                  <input id="apply-applicant-phone" required minLength={7} maxLength={30} value={applicantPhone} onChange={(e) => setApplicantPhone(e.target.value)} className="form-input" />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.25rem' }}>Role / Title *</label>
                  <input id="apply-applicant-role" required minLength={2} maxLength={80} value={applicantRoleTitle} onChange={(e) => setApplicantRoleTitle(e.target.value)} className="form-input" placeholder="e.g. Proprietor, Principal" />
                </div>
              </div>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.25rem' }}>Additional Notes (Optional)</label>
                <textarea id="apply-notes" rows={2} maxLength={1000} value={applicantNotes} onChange={(e) => setApplicantNotes(e.target.value)} className="form-input" />
              </div>
            </section>

            <section style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <h2 style={{ fontSize: '0.95rem', fontWeight: 700, color: 'var(--gold-glow)', margin: 0, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <ShieldCheck size={16} />
                <span>3. Proposed Initial School Administrator</span>
              </h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', fontSize: '0.86rem', cursor: 'pointer' }}>
                  <input
                    id="apply-admin-mode-separate"
                    name="proposedAdminMode"
                    type="radio"
                    checked={!proposedAdminSameAsApplicant}
                    onChange={() => setProposedAdminSameAsApplicant(false)}
                  />
                  <span>Nominate a separate initial School Administrator</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', fontSize: '0.86rem', cursor: 'pointer' }}>
                  <input
                    id="apply-admin-mode-same"
                    name="proposedAdminMode"
                    type="radio"
                    checked={proposedAdminSameAsApplicant}
                    onChange={() => setProposedAdminSameAsApplicant(true)}
                  />
                  <span>Use the applicant above as the initial School Administrator</span>
                </label>
              </div>

              {!proposedAdminSameAsApplicant && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.85rem' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.25rem' }}>Admin First Name *</label>
                    <input id="apply-admin-first" required maxLength={80} value={proposedAdminFirstName} onChange={(e) => setProposedAdminFirstName(e.target.value)} className="form-input" />
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.25rem' }}>Admin Last Name *</label>
                    <input id="apply-admin-last" required maxLength={80} value={proposedAdminLastName} onChange={(e) => setProposedAdminLastName(e.target.value)} className="form-input" />
                  </div>
                  <div style={{ gridColumn: '1 / -1' }}>
                    <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.25rem' }}>Admin Email *</label>
                    <input id="apply-admin-email" type="email" required value={proposedAdminEmail} onChange={(e) => setProposedAdminEmail(e.target.value)} className="form-input" />
                    <p style={{ margin: '0.3rem 0 0', fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                      If this email belongs to an existing SchoolOS account, the administrator may be asked to verify account ownership during activation.
                    </p>
                  </div>
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.25rem' }}>Admin Phone (Optional)</label>
                    <input id="apply-admin-phone" maxLength={30} value={proposedAdminPhone} onChange={(e) => setProposedAdminPhone(e.target.value)} className="form-input" />
                  </div>
                </div>
              )}
            </section>

            <button id="submit-school-application-btn" type="submit" disabled={submitting} className="btn-primary" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}>
              <Send size={16} />
              <span>{submitting ? 'Submitting Application...' : 'Submit School Application'}</span>
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
