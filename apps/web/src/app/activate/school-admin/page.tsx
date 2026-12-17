'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api-client';
import {
  Shield,
  Lock,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Building2,
  Mail,
  Loader2,
  ArrowRight,
} from 'lucide-react';

interface VerificationData {
  tenantName: string;
  schoolName: string;
  schoolCode: string;
  adminFirstName: string;
  adminLastName: string;
  adminEmail: string;
  requiresExistingPasswordVerification?: boolean;
  expiresAt: string;
}

export default function SchoolAdminActivationPage() {
  const [token, setToken] = useState<string | null>(null);
  const [verification, setVerification] = useState<VerificationData | null>(null);
  const [isVerifying, setIsVerifying] = useState(true);
  const [verificationError, setVerificationError] = useState<string | null>(null);

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [isActivated, setIsActivated] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    let rawToken: string | null = null;
    const hash = window.location.hash;
    if (hash && hash.startsWith('#')) {
      rawToken = new URLSearchParams(hash.substring(1)).get('token');
    }
    if (!rawToken && window.location.search) {
      rawToken = new URLSearchParams(window.location.search).get('token');
    }

    if (window.location.hash || window.location.search) {
      window.history.replaceState(null, '', window.location.pathname);
    }

    if (!rawToken) {
      setVerificationError('Missing activation token. Please use the invitation link provided by your Platform Administrator.');
      setIsVerifying(false);
      return;
    }

    setToken(rawToken);
    (async () => {
      try {
        const res = await apiFetch<VerificationData>('api/v1/platform/schools/invitations/verify', {
          method: 'POST',
          body: JSON.stringify({ token: rawToken }),
        });
        if (res.success && res.data) {
          setVerification(res.data);
        } else {
          setVerificationError(res.message || 'Activation link is invalid or expired.');
        }
      } catch (err: any) {
        setVerificationError(err.message || 'Failed to verify activation link.');
      } finally {
        setIsVerifying(false);
      }
    })();
  }, []);

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const isExisting = Boolean(verification?.requiresExistingPasswordVerification);
    if (!isExisting && password.length < 8) {
      setFormError('Password must be at least 8 characters long.');
      return;
    }
    if (!isExisting && password !== confirmPassword) {
      setFormError('Passwords do not match.');
      return;
    }
    if (isExisting && !password) {
      setFormError('Please enter your existing SchoolOS account password to verify ownership.');
      return;
    }
    if (!token) {
      setFormError('Missing activation token.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await apiFetch<{ activated: boolean; email: string }>(
        'api/v1/platform/schools/invitations/activate',
        {
          method: 'POST',
          body: JSON.stringify({ token, password }),
        }
      );
      if (res.success && res.data?.activated) {
        setIsActivated(true);
      } else {
        setFormError(res.message || 'Activation failed.');
      }
    } catch (err: any) {
      setFormError(err.message || 'Activation failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.5rem' }}>
      <div className="glass-panel" style={{ width: '100%', maxWidth: '460px', padding: '2rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '1rem' }}>
          <Shield size={22} style={{ color: 'var(--gold-glow)' }} />
          <h1 style={{ fontSize: '1.25rem', fontWeight: 800, margin: 0 }}>
            School Administrator Activation
          </h1>
        </div>

        {isVerifying ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', color: 'var(--text-secondary)', padding: '1.5rem 0' }}>
            <Loader2 size={18} className="animate-spin" />
            <span>Verifying invitation token...</span>
          </div>
        ) : verificationError ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ padding: '0.9rem', borderRadius: '10px', background: 'rgba(239, 68, 68, 0.14)', border: '1px solid rgba(239, 68, 68, 0.4)', color: '#FCA5A5', display: 'flex', gap: '0.5rem', alignItems: 'center', fontSize: '0.88rem' }}>
              <AlertCircle size={18} />
              <span>{verificationError}</span>
            </div>
            <Link href="/login" className="btn-secondary" style={{ textAlign: 'center', textDecoration: 'none' }}>
              Return to Login
            </Link>
          </div>
        ) : isActivated ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ padding: '1rem', borderRadius: '10px', background: 'rgba(16, 185, 129, 0.14)', border: '1px solid rgba(16, 185, 129, 0.4)', color: '#6EE7B7', display: 'flex', gap: '0.55rem', alignItems: 'center', fontSize: '0.9rem' }}>
              <CheckCircle2 size={18} />
              <span>
                Your School Administrator account for <strong>{verification?.schoolName}</strong> is now active.
              </span>
            </div>
            <Link
              href="/login"
              className="btn-primary"
              style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '0.45rem', textDecoration: 'none' }}
            >
              <span>Sign In to SchoolOS</span>
              <ArrowRight size={16} />
            </Link>
          </div>
        ) : verification ? (
          <form onSubmit={handleActivate} style={{ display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
            <div className="glass-card" style={{ padding: '0.9rem', fontSize: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 700 }}>
                <Building2 size={15} style={{ color: 'var(--teal-glow)' }} />
                <span>{verification.schoolName} ({verification.schoolCode})</span>
              </div>
              <div style={{ color: 'var(--text-secondary)' }}>{verification.tenantName}</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: 'var(--text-secondary)' }}>
                <Mail size={13} />
                <span>{verification.adminFirstName} {verification.adminLastName} • {verification.adminEmail}</span>
              </div>
            </div>

            {formError && (
              <div style={{ padding: '0.75rem', borderRadius: '8px', background: 'rgba(239, 68, 68, 0.14)', border: '1px solid rgba(239, 68, 68, 0.4)', color: '#FCA5A5', fontSize: '0.84rem' }}>
                {formError}
              </div>
            )}

            {verification.requiresExistingPasswordVerification && (
              <div style={{ padding: '0.75rem', borderRadius: '8px', background: 'rgba(13, 148, 136, 0.14)', border: '1px solid rgba(13, 148, 136, 0.4)', color: '#5EEAD4', fontSize: '0.82rem' }}>
                This email matches an existing SchoolOS account. Enter your current SchoolOS password to verify ownership and accept this administrator appointment. Your existing password will not be changed.
              </div>
            )}

            <div>
              <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.3rem' }}>
                {verification.requiresExistingPasswordVerification
                  ? 'Existing SchoolOS Password'
                  : 'Create Password (min. 8 characters)'}
              </label>
              <div style={{ position: 'relative' }}>
                <Lock size={15} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-secondary)' }} />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={verification.requiresExistingPasswordVerification ? 1 : 8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="form-input"
                  style={{ paddingLeft: '2.2rem', paddingRight: '2.4rem' }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  style={{ position: 'absolute', right: '0.65rem', top: '50%', transform: 'translateY(-50%)', background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            {!verification.requiresExistingPasswordVerification && (
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', marginBottom: '0.3rem' }}>
                  Confirm Password
                </label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="form-input"
                />
              </div>
            )}

            <button type="submit" disabled={isSubmitting} className="btn-primary">
              {isSubmitting
                ? 'Activating Account...'
                : verification.requiresExistingPasswordVerification
                  ? 'Verify Ownership & Accept Appointment'
                  : 'Activate School Administrator Account'}
            </button>
          </form>
        ) : null}
      </div>
    </div>
  );
}
