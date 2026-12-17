'use client';

import React, { useEffect, useState, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { apiFetch } from '@/lib/api-client';
import {
  Search,
  AlertCircle,
  CheckCircle2,
  Clock,
  ArrowLeft,
  Send,
  XCircle,
} from 'lucide-react';

interface PublicApplicationStatus {
  applicationNumber: string;
  status: 'PENDING_REVIEW' | 'INFO_REQUESTED' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
  schoolName: string;
  organizationName?: string | null;
  primaryCampusName: string;
  countryState: string;
  reviewerPrompt?: string | null;
  rejectionCode?: string | null;
  rejectionMessage?: string | null;
  publicRejectionDetail?: string | null;
  createdAt: string;
  updatedAt: string;
  closedAt?: string | null;
  approvedAt?: string | null;
}

function ApplicationStatusContent() {
  const searchParams = useSearchParams();
  const [applicationNumber, setApplicationNumber] = useState(searchParams.get('app') || '');
  const [token, setToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [record, setRecord] = useState<PublicApplicationStatus | null>(null);

  const [responseText, setResponseText] = useState('');
  const [withdrawalReason, setWithdrawalReason] = useState('');
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const performLookup = async (appNum: string, rawToken: string) => {
    setError(null);
    setActionMsg(null);
    setLoading(true);
    try {
      const res = await apiFetch<PublicApplicationStatus>('api/v1/public/school-applications/status', {
        method: 'POST',
        body: JSON.stringify({ applicationNumber: appNum.trim(), token: rawToken.trim() }),
      });
      if (res.success && res.data) {
        setRecord(res.data);
      } else {
        setError(res.message || 'Unable to retrieve application status.');
      }
    } catch (err: any) {
      setError(err.message || 'Unable to retrieve application status.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const hash = window.location.hash;
    let rawToken = '';
    if (hash && hash.startsWith('#')) {
      rawToken = new URLSearchParams(hash.substring(1)).get('token') || '';
    }
    const appParam = searchParams.get('app') || '';
    if (window.location.hash) {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    }
    if (rawToken) {
      setToken(rawToken);
      if (appParam) {
        setApplicationNumber(appParam);
        performLookup(appParam, rawToken);
      }
    }
  }, [searchParams]);

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!applicationNumber.trim() || !token.trim()) {
      setError('Both application reference number and secret status token are required.');
      return;
    }
    await performLookup(applicationNumber, token);
  };

  const handleRespond = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!record || submitting) return;
    setSubmitting(true);
    setError(null);
    setActionMsg(null);
    try {
      const res = await apiFetch<PublicApplicationStatus>('api/v1/public/school-applications/respond', {
        method: 'POST',
        body: JSON.stringify({
          applicationNumber: record.applicationNumber,
          token,
          responseText: responseText.trim(),
        }),
      });
      if (res.success && res.data) {
        setRecord(res.data);
        setResponseText('');
        setActionMsg('Your response has been submitted and your application is back under review.');
      }
    } catch (err: any) {
      setError(err.message || 'Failed to submit response.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdraw = async () => {
    if (!record || submitting) return;
    setSubmitting(true);
    setError(null);
    setActionMsg(null);
    try {
      const res = await apiFetch<PublicApplicationStatus>('api/v1/public/school-applications/withdraw', {
        method: 'POST',
        body: JSON.stringify({
          applicationNumber: record.applicationNumber,
          token,
          withdrawalReason: withdrawalReason.trim() || undefined,
        }),
      });
      if (res.success && res.data) {
        setRecord(res.data);
        setActionMsg('Your application has been withdrawn.');
      }
    } catch (err: any) {
      setError(err.message || 'Failed to withdraw application.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main style={{ minHeight: '100vh', padding: '2rem 1rem', display: 'flex', justifyContent: 'center' }}>
      <div className="glass-panel" style={{ width: '100%', maxWidth: '620px', padding: '2rem', alignSelf: 'flex-start' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', gap: '0.75rem', flexWrap: 'wrap' }}>
          <h1 style={{ fontSize: '1.3rem', fontWeight: 800, margin: 0 }}>School Application Status</h1>
          <Link href="/login" className="btn-secondary" style={{ width: 'auto', display: 'inline-flex', alignItems: 'center', gap: '0.4rem', textDecoration: 'none', padding: '0.4rem 0.8rem', fontSize: '0.82rem' }}>
            <ArrowLeft size={14} />
            <span>Login</span>
          </Link>
        </div>

        {error && (
          <div style={{ padding: '0.85rem', borderRadius: '10px', background: 'rgba(239, 68, 68, 0.14)', border: '1px solid rgba(239, 68, 68, 0.4)', color: '#FCA5A5', display: 'flex', gap: '0.5rem', alignItems: 'center', fontSize: '0.85rem', marginBottom: '1rem' }}>
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        {actionMsg && (
          <div style={{ padding: '0.85rem', borderRadius: '10px', background: 'rgba(16, 185, 129, 0.14)', border: '1px solid rgba(16, 185, 129, 0.4)', color: '#6EE7B7', display: 'flex', gap: '0.5rem', alignItems: 'center', fontSize: '0.85rem', marginBottom: '1rem' }}>
            <CheckCircle2 size={16} />
            <span>{actionMsg}</span>
          </div>
        )}

        <form onSubmit={handleLookup} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', marginBottom: '1.25rem' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.25rem' }}>Application Reference Number</label>
            <input id="status-app-number" required value={applicationNumber} onChange={(e) => setApplicationNumber(e.target.value)} className="form-input" placeholder="e.g. APP-2026-00001" />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.25rem' }}>Private Status Token (from your email link)</label>
            <input id="status-token-input" required value={token} onChange={(e) => setToken(e.target.value)} className="form-input" placeholder="Paste your secret status token" />
          </div>
          <button type="submit" disabled={loading} className="btn-primary" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem' }}>
            <Search size={15} />
            <span>{loading ? 'Checking Status...' : 'Check Application Status'}</span>
          </button>
        </form>

        {record && (
          <div className="glass-card" style={{ padding: '1.15rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>{record.applicationNumber}</div>
                <div style={{ fontSize: '1.05rem', fontWeight: 700 }}>{record.schoolName}</div>
                <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>{record.primaryCampusName} • {record.countryState}</div>
              </div>
              <span style={{ padding: '0.3rem 0.65rem', borderRadius: '9999px', fontSize: '0.75rem', fontWeight: 700, background: 'rgba(245, 158, 11, 0.16)', color: '#FCD34D', border: '1px solid rgba(245, 158, 11, 0.35)', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                <Clock size={12} />
                <span>{record.status}</span>
              </span>
            </div>

            {record.status === 'REJECTED' && (
              <div style={{ padding: '0.85rem', borderRadius: '8px', background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)', fontSize: '0.85rem' }}>
                <strong>Decision Reason:</strong> {record.rejectionMessage}
                {record.publicRejectionDetail && <p style={{ margin: '0.35rem 0 0', color: 'var(--text-secondary)' }}>{record.publicRejectionDetail}</p>}
              </div>
            )}

            {record.status === 'INFO_REQUESTED' && (
              <form onSubmit={handleRespond} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', borderTop: '1px solid var(--border-subtle)', paddingTop: '0.85rem' }}>
                <div style={{ padding: '0.85rem', borderRadius: '8px', background: 'rgba(59, 130, 246, 0.12)', border: '1px solid rgba(59, 130, 246, 0.35)', fontSize: '0.85rem' }}>
                  <strong>Reviewer Request:</strong>
                  <p style={{ margin: '0.3rem 0 0' }}>{record.reviewerPrompt}</p>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.25rem' }}>Your Response *</label>
                  <textarea id="status-response-text" required minLength={2} rows={3} value={responseText} onChange={(e) => setResponseText(e.target.value)} className="form-input" placeholder="Provide the requested details..." />
                </div>
                <button type="submit" disabled={submitting} className="btn-primary" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem' }}>
                  <Send size={15} />
                  <span>{submitting ? 'Submitting...' : 'Submit Response'}</span>
                </button>
              </form>
            )}

            {(record.status === 'PENDING_REVIEW' || record.status === 'INFO_REQUESTED') && (
              <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <input
                  type="text"
                  value={withdrawalReason}
                  onChange={(e) => setWithdrawalReason(e.target.value)}
                  className="form-input"
                  placeholder="Optional reason for withdrawal..."
                />
                <button type="button" onClick={handleWithdraw} disabled={submitting} className="btn-secondary" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem', color: '#FCA5A5', borderColor: 'rgba(239, 68, 68, 0.35)' }}>
                  <XCircle size={15} />
                  <span>Withdraw Application</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  );
}

export default function ApplyStatusPage() {
  return (
    <Suspense fallback={<div style={{ padding: '2rem', textAlign: 'center' }}>Loading application status...</div>}>
      <ApplicationStatusContent />
    </Suspense>
  );
}
