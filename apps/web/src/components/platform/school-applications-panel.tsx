'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api-client';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Eye,
  KeyRound,
  RefreshCw,
  Send,
  X,
  XCircle,
} from 'lucide-react';

export interface SchoolApplicationSummary {
  id: string;
  applicationNumber: string;
  schoolName: string;
  organizationName?: string | null;
  primaryCampusName: string;
  countryState: string;
  applicantFirstName: string;
  applicantLastName: string;
  applicantEmail: string;
  proposedAdminFirstName: string;
  proposedAdminLastName: string;
  proposedAdminEmail: string;
  status: 'PENDING_REVIEW' | 'INFO_REQUESTED' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
  rejectionCode?: string | null;
  ackDeliveryStatus: string;
  outcomeDeliveryStatus?: string | null;
  provisionedSchoolId?: string | null;
  provisioningAttemptCount: number;
  createdAt: string;
}

interface ApplicationDetailResponse {
  application: any;
  suggestedIdentifiers: {
    assignedTenantSlug: string;
    assignedSchoolCode: string;
    assignedCampusCode: string;
  };
  reviewIndicators: {
    duplicateApplications: { id: string; applicationNumber: string; schoolName: string; status: string }[];
    suggestedSlugInUse: boolean;
    existingAdminAccount: { matched: boolean; isActive: boolean; isSuspended: boolean } | null;
  };
}

const REJECTION_CODES = [
  { value: 'INCOMPLETE_OR_UNVERIFIED_INFO', label: 'Incomplete or unverified information' },
  { value: 'DUPLICATE_OR_EXISTING_SCHOOL', label: 'Duplicate or existing school record' },
  { value: 'INELIGIBLE_INSTITUTION', label: 'Ineligible institution' },
  { value: 'APPLICANT_NON_RESPONSE', label: 'Applicant did not respond in time' },
  { value: 'POLICY_OR_COMPLIANCE', label: 'Policy or compliance restriction' },
  { value: 'OTHER', label: 'Other' },
];

export function SchoolApplicationsPanel({ onApprovedSchool }: { onApprovedSchool?: () => void }) {
  const [applications, setApplications] = useState<SchoolApplicationSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [oneTimeLink, setOneTimeLink] = useState<{ label: string; url: string; expiresAt: string } | null>(null);

  const [selectedDetail, setSelectedDetail] = useState<ApplicationDetailResponse | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Approve form fields
  const [assignedTenantSlug, setAssignedTenantSlug] = useState('');
  const [assignedSchoolCode, setAssignedSchoolCode] = useState('');
  const [assignedCampusCode, setAssignedCampusCode] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [confirmExistingAdmin, setConfirmExistingAdmin] = useState(false);

  // Request info / Reject fields
  const [reviewerPrompt, setReviewerPrompt] = useState('');
  const [rejectionCode, setRejectionCode] = useState('INCOMPLETE_OR_UNVERIFIED_INFO');
  const [publicRejectionDetail, setPublicRejectionDetail] = useState('');
  const [internalNotes, setInternalNotes] = useState('');

  const loadApplications = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : '';
      const res = await apiFetch<SchoolApplicationSummary[]>(`api/v1/platform/school-applications${qs}`);
      if (res.success && Array.isArray(res.data)) {
        setApplications(res.data);
      } else {
        setError(res.message || 'Failed to load applications.');
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load applications.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadApplications();
  }, [loadApplications]);

  const openDetail = async (id: string) => {
    setDetailLoading(true);
    setActionError(null);
    try {
      const res = await apiFetch<ApplicationDetailResponse>(`api/v1/platform/school-applications/${id}`);
      if (res.success && res.data) {
        setSelectedDetail(res.data);
        setAssignedTenantSlug(res.data.suggestedIdentifiers.assignedTenantSlug);
        setAssignedSchoolCode(res.data.suggestedIdentifiers.assignedSchoolCode);
        setAssignedCampusCode(res.data.suggestedIdentifiers.assignedCampusCode);
        setOrganizationName(res.data.application.organizationName || res.data.application.schoolName);
        setInternalNotes(res.data.application.internalNotes || '');
        setConfirmExistingAdmin(false);
        setReviewerPrompt('');
        setPublicRejectionDetail('');
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load application details.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleApprove = async () => {
    if (!selectedDetail || actionBusy) return;
    setActionBusy(true);
    setActionError(null);
    setNotice(null);
    try {
      const res = await apiFetch<any>(`api/v1/platform/school-applications/${selectedDetail.application.id}/approve`, {
        method: 'POST',
        body: JSON.stringify({
          assignedTenantSlug,
          assignedSchoolCode,
          assignedCampusCode,
          organizationName,
          confirmExistingAdminAppointment: confirmExistingAdmin,
          internalNotes,
        }),
      });
      if (res.success && res.data) {
        if (res.data.oneTimeActivation?.activationPath && typeof window !== 'undefined') {
          setOneTimeLink({
            label: `Activation Link for ${selectedDetail.application.schoolName}`,
            url: `${window.location.origin}${res.data.oneTimeActivation.activationPath}`,
            expiresAt: res.data.oneTimeActivation.expiresAt,
          });
        }
        setNotice(`Application ${selectedDetail.application.applicationNumber} approved and provisioned.`);
        setSelectedDetail(null);
        await loadApplications();
        onApprovedSchool?.();
      }
    } catch (err: any) {
      setActionError(err.message || 'Approval failed.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleRequestInfo = async () => {
    if (!selectedDetail || actionBusy) return;
    setActionBusy(true);
    setActionError(null);
    try {
      const res = await apiFetch<any>(`api/v1/platform/school-applications/${selectedDetail.application.id}/request-info`, {
        method: 'POST',
        body: JSON.stringify({ reviewerPrompt, internalNotes }),
      });
      if (res.success && res.data) {
        if (res.data.oneTimeStatusLink?.statusPath && typeof window !== 'undefined') {
          setOneTimeLink({
            label: `Status Response Link for ${selectedDetail.application.applicationNumber}`,
            url: `${window.location.origin}${res.data.oneTimeStatusLink.statusPath}`,
            expiresAt: res.data.oneTimeStatusLink.expiresAt,
          });
        }
        setNotice(`Information requested for ${selectedDetail.application.applicationNumber}.`);
        setSelectedDetail(null);
        await loadApplications();
      }
    } catch (err: any) {
      setActionError(err.message || 'Failed to request information.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleReject = async () => {
    if (!selectedDetail || actionBusy) return;
    setActionBusy(true);
    setActionError(null);
    try {
      const res = await apiFetch<any>(`api/v1/platform/school-applications/${selectedDetail.application.id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ rejectionCode, publicRejectionDetail, internalNotes }),
      });
      if (res.success) {
        setNotice(`Application ${selectedDetail.application.applicationNumber} rejected.`);
        setSelectedDetail(null);
        await loadApplications();
      }
    } catch (err: any) {
      setActionError(err.message || 'Failed to reject application.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleReissueStatusToken = async () => {
    if (!selectedDetail || actionBusy) return;
    setActionBusy(true);
    setActionError(null);
    try {
      const res = await apiFetch<any>(`api/v1/platform/school-applications/${selectedDetail.application.id}/status-token/reissue`, {
        method: 'POST',
        body: JSON.stringify({ internalNotes }),
      });
      if (res.success && res.data) {
        if (res.data.oneTimeStatusLink?.statusPath && typeof window !== 'undefined') {
          setOneTimeLink({
            label: `Reissued Status Link for ${selectedDetail.application.applicationNumber}`,
            url: `${window.location.origin}${res.data.oneTimeStatusLink.statusPath}`,
            expiresAt: res.data.oneTimeStatusLink.expiresAt,
          });
        }
        setNotice(`Status link reissued for ${selectedDetail.application.applicationNumber} (Delivery: ${res.data.deliveryStatus}).`);
      }
    } catch (err: any) {
      setActionError(err.message || 'Failed to reissue status link.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleReissueApprovedInvitation = async () => {
    if (!selectedDetail || actionBusy) return;
    setActionBusy(true);
    setActionError(null);
    try {
      const res = await apiFetch<any>(`api/v1/platform/school-applications/${selectedDetail.application.id}/invitation/reissue`, {
        method: 'POST',
      });
      if (res.success && res.data) {
        if (res.data.oneTimeActivation?.activationPath && typeof window !== 'undefined') {
          setOneTimeLink({
            label: `Reissued Admin Activation Link for ${selectedDetail.application.schoolName}`,
            url: `${window.location.origin}${res.data.oneTimeActivation.activationPath}`,
            expiresAt: res.data.oneTimeActivation.expiresAt,
          });
        }
        setNotice(`Administrator invitation reissued for ${selectedDetail.application.applicationNumber}.`);
      }
    } catch (err: any) {
      setActionError(err.message || 'Failed to reissue administrator invitation.');
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="form-input" style={{ maxWidth: '220px' }}>
          <option value="">All Statuses</option>
          <option value="PENDING_REVIEW">Pending Review</option>
          <option value="INFO_REQUESTED">Info Requested</option>
          <option value="APPROVED">Approved</option>
          <option value="REJECTED">Rejected</option>
          <option value="WITHDRAWN">Withdrawn</option>
        </select>
        <button onClick={loadApplications} className="btn-secondary" style={{ width: 'auto', padding: '0.5rem 0.9rem' }}>
          <RefreshCw size={14} />
          <span>Refresh Applications</span>
        </button>
      </div>

      {error && (
        <div style={{ padding: '0.85rem', borderRadius: '10px', background: 'rgba(239, 68, 68, 0.14)', border: '1px solid rgba(239, 68, 68, 0.4)', color: '#FCA5A5', display: 'flex', gap: '0.5rem', alignItems: 'center', fontSize: '0.85rem' }}>
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div style={{ padding: '0.85rem', borderRadius: '10px', background: 'rgba(16, 185, 129, 0.14)', border: '1px solid rgba(16, 185, 129, 0.4)', color: '#6EE7B7', display: 'flex', gap: '0.5rem', alignItems: 'center', fontSize: '0.85rem' }}>
          <CheckCircle2 size={16} />
          <span>{notice}</span>
        </div>
      )}

      {oneTimeLink && (
        <div className="glass-card" style={{ padding: '1rem', borderColor: 'rgba(245, 158, 11, 0.45)', background: 'rgba(245, 158, 11, 0.08)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
            <strong style={{ color: 'var(--gold-glow)', fontSize: '0.9rem' }}>{oneTimeLink.label}</strong>
            <button onClick={() => setOneTimeLink(null)} style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}>
              <X size={15} />
            </button>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <code style={{ flex: 1, fontSize: '0.78rem', padding: '0.45rem 0.6rem', borderRadius: '6px', background: 'rgba(0,0,0,0.25)', wordBreak: 'break-all' }}>
              {oneTimeLink.url}
            </code>
            <button
              onClick={() => navigator.clipboard?.writeText(oneTimeLink.url)}
              className="btn-secondary"
              style={{ width: 'auto', padding: '0.45rem 0.75rem', fontSize: '0.8rem' }}
            >
              <Copy size={13} />
              <span>Copy</span>
            </button>
          </div>
        </div>
      )}

      <div className="glass-card" style={{ overflowX: 'auto' }}>
        {loading ? (
          <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>Loading school applications...</div>
        ) : applications.length === 0 ? (
          <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-secondary)' }}>No school applications found.</div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border-subtle)', textAlign: 'left', color: 'var(--text-secondary)' }}>
                <th style={{ padding: '0.75rem' }}>Reference</th>
                <th style={{ padding: '0.75rem' }}>School</th>
                <th style={{ padding: '0.75rem' }}>Applicant</th>
                <th style={{ padding: '0.75rem' }}>Proposed Admin</th>
                <th style={{ padding: '0.75rem' }}>Status</th>
                <th style={{ padding: '0.75rem', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {applications.map((app) => (
                <tr key={app.id} style={{ borderBottom: '1px solid var(--border-subtle)' }}>
                  <td style={{ padding: '0.75rem', fontWeight: 700 }}>{app.applicationNumber}</td>
                  <td style={{ padding: '0.75rem' }}>
                    <div style={{ fontWeight: 600 }}>{app.schoolName}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{app.primaryCampusName} • {app.countryState}</div>
                  </td>
                  <td style={{ padding: '0.75rem' }}>
                    <div>{app.applicantFirstName} {app.applicantLastName}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{app.applicantEmail}</div>
                  </td>
                  <td style={{ padding: '0.75rem' }}>
                    <div>{app.proposedAdminFirstName} {app.proposedAdminLastName}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{app.proposedAdminEmail}</div>
                  </td>
                  <td style={{ padding: '0.75rem', fontWeight: 700 }}>{app.status}</td>
                  <td style={{ padding: '0.75rem', textAlign: 'right' }}>
                    <button onClick={() => openDetail(app.id)} className="btn-secondary" style={{ width: 'auto', padding: '0.35rem 0.7rem', fontSize: '0.78rem' }}>
                      <Eye size={13} />
                      <span>Review</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {(selectedDetail || detailLoading) && (
        <div className="modal-overlay" style={{ position: 'fixed', inset: 0, background: 'rgba(2, 6, 23, 0.72)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem', zIndex: 60 }}>
          <div className="glass-panel modal-dialog" style={{ width: '100%', maxWidth: '680px', maxHeight: '90vh', overflowY: 'auto', padding: '1.5rem' }}>
            {detailLoading || !selectedDetail ? (
              <div style={{ padding: '2rem', textAlign: 'center' }}>Loading application details...</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{selectedDetail.application.applicationNumber} • {selectedDetail.application.status}</div>
                    <h2 style={{ fontSize: '1.2rem', fontWeight: 800, margin: 0 }}>{selectedDetail.application.schoolName}</h2>
                  </div>
                  <button onClick={() => setSelectedDetail(null)} style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                    <X size={18} />
                  </button>
                </div>

                {actionError && (
                  <div style={{ padding: '0.75rem', borderRadius: '8px', background: 'rgba(239, 68, 68, 0.14)', border: '1px solid rgba(239, 68, 68, 0.4)', color: '#FCA5A5', fontSize: '0.84rem' }}>
                    {actionError}
                  </div>
                )}

                {selectedDetail.reviewIndicators.duplicateApplications.length > 0 && (
                  <div style={{ padding: '0.75rem', borderRadius: '8px', background: 'rgba(245, 158, 11, 0.14)', border: '1px solid rgba(245, 158, 11, 0.4)', color: '#FCD34D', fontSize: '0.82rem' }}>
                    <strong>Possible Duplicate Applications:</strong>{' '}
                    {selectedDetail.reviewIndicators.duplicateApplications.map((d) => `${d.applicationNumber} (${d.schoolName} — ${d.status})`).join(', ')}
                  </div>
                )}

                {selectedDetail.reviewIndicators.existingAdminAccount && (
                  <div style={{ padding: '0.75rem', borderRadius: '8px', background: 'rgba(13, 148, 136, 0.14)', border: '1px solid rgba(13, 148, 136, 0.4)', color: '#5EEAD4', fontSize: '0.82rem' }}>
                    <strong>Existing Global SchoolOS Account Matched:</strong>{' '}
                    {selectedDetail.application.proposedAdminEmail} (Active: {String(selectedDetail.reviewIndicators.existingAdminAccount.isActive)}, Suspended: {String(selectedDetail.reviewIndicators.existingAdminAccount.isSuspended)})
                  </div>
                )}

                <div className="glass-card" style={{ padding: '0.9rem', fontSize: '0.83rem', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                  <div>
                    <div style={{ fontWeight: 700, marginBottom: '0.2rem' }}>Applicant Contact</div>
                    <div>{selectedDetail.application.applicantFirstName} {selectedDetail.application.applicantLastName} ({selectedDetail.application.applicantRoleTitle})</div>
                    <div style={{ color: 'var(--text-secondary)' }}>{selectedDetail.application.applicantEmail} • {selectedDetail.application.applicantPhone}</div>
                  </div>
                  <div>
                    <div style={{ fontWeight: 700, marginBottom: '0.2rem' }}>Proposed Initial School Admin</div>
                    <div>{selectedDetail.application.proposedAdminFirstName} {selectedDetail.application.proposedAdminLastName}</div>
                    <div style={{ color: 'var(--text-secondary)' }}>{selectedDetail.application.proposedAdminEmail}</div>
                  </div>
                </div>

                {selectedDetail.application.applicantResponse && (
                  <div className="glass-card" style={{ padding: '0.85rem', fontSize: '0.83rem' }}>
                    <strong>Applicant Follow-Up Response:</strong>
                    <p style={{ margin: '0.3rem 0 0' }}>{selectedDetail.application.applicantResponse}</p>
                  </div>
                )}

                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', marginBottom: '0.25rem' }}>Internal Reviewer Notes (Private)</label>
                  <textarea rows={2} value={internalNotes} onChange={(e) => setInternalNotes(e.target.value)} className="form-input" />
                </div>

                {(selectedDetail.application.status === 'PENDING_REVIEW' || selectedDetail.application.status === 'INFO_REQUESTED') && (
                  <>
                    <div className="glass-card" style={{ padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                      <strong style={{ fontSize: '0.88rem', color: 'var(--teal-glow, #2DD4BF)' }}>Approve &amp; Provision Workspace</strong>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.65rem' }}>
                        <div>
                          <label style={{ fontSize: '0.75rem' }}>Organization Name</label>
                          <input value={organizationName} onChange={(e) => setOrganizationName(e.target.value)} className="form-input" />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.75rem' }}>Tenant Slug {selectedDetail.reviewIndicators.suggestedSlugInUse ? '(In Use!)' : ''}</label>
                          <input value={assignedTenantSlug} onChange={(e) => setAssignedTenantSlug(e.target.value.toLowerCase())} className="form-input" />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.75rem' }}>School Code</label>
                          <input value={assignedSchoolCode} onChange={(e) => setAssignedSchoolCode(e.target.value.toUpperCase())} className="form-input" />
                        </div>
                        <div>
                          <label style={{ fontSize: '0.75rem' }}>Primary Campus Code</label>
                          <input value={assignedCampusCode} onChange={(e) => setAssignedCampusCode(e.target.value.toUpperCase())} className="form-input" />
                        </div>
                      </div>
                      {selectedDetail.reviewIndicators.existingAdminAccount && (
                        <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.82rem', cursor: 'pointer' }}>
                          <input type="checkbox" checked={confirmExistingAdmin} onChange={(e) => setConfirmExistingAdmin(e.target.checked)} />
                          <span>Confirm appointing this existing global SchoolOS user as initial School Admin</span>
                        </label>
                      )}
                      <button onClick={handleApprove} disabled={actionBusy} className="btn-primary">
                        {actionBusy ? 'Provisioning...' : 'Approve & Provision School'}
                      </button>
                    </div>

                    <div className="glass-card" style={{ padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                      <strong style={{ fontSize: '0.86rem' }}>Request Additional Information</strong>
                      <textarea rows={2} value={reviewerPrompt} onChange={(e) => setReviewerPrompt(e.target.value)} className="form-input" placeholder="Describe what information is needed..." />
                      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <button onClick={handleRequestInfo} disabled={actionBusy || reviewerPrompt.trim().length < 5} className="btn-secondary" style={{ width: 'auto' }}>
                          <Send size={13} />
                          <span>Request Info</span>
                        </button>
                        <button onClick={handleReissueStatusToken} disabled={actionBusy} className="btn-secondary" style={{ width: 'auto' }}>
                          <KeyRound size={13} />
                          <span>Reissue Status Link</span>
                        </button>
                      </div>
                    </div>

                    <div className="glass-card" style={{ padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                      <strong style={{ fontSize: '0.86rem', color: '#FCA5A5' }}>Reject Application</strong>
                      <select value={rejectionCode} onChange={(e) => setRejectionCode(e.target.value)} className="form-input">
                        {REJECTION_CODES.map((c) => (
                          <option key={c.value} value={c.value}>{c.label}</option>
                        ))}
                      </select>
                      <input value={publicRejectionDetail} onChange={(e) => setPublicRejectionDetail(e.target.value)} className="form-input" placeholder="Optional non-sensitive public detail..." />
                      <button onClick={handleReject} disabled={actionBusy} className="btn-secondary" style={{ width: 'auto', color: '#FCA5A5', borderColor: 'rgba(239, 68, 68, 0.4)' }}>
                        <XCircle size={13} />
                        <span>Reject Application</span>
                      </button>
                    </div>
                  </>
                )}

                {selectedDetail.application.status === 'APPROVED' && (
                  <button onClick={handleReissueApprovedInvitation} disabled={actionBusy} className="btn-secondary" style={{ width: 'auto' }}>
                    <KeyRound size={14} />
                    <span>Reissue Approved Admin Invitation</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
