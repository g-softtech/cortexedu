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
  Users,
  Mail,
  Loader2,
  ArrowRight,
  GraduationCap
} from 'lucide-react';

interface LinkedWard {
  id: string;
  name: string;
  studentNumber: string;
}

interface VerificationData {
  valid: boolean;
  email: string;
  guardianName: string;
  organizationName: string;
  expiresAt: string;
  linkedWards: LinkedWard[];
}

export default function GuardianActivationPage() {
  const [token, setToken] = useState<string | null>(null);
  const [verification, setVerification] = useState<VerificationData | null>(null);
  const [isVerifying, setIsVerifying] = useState(true);
  const [verificationError, setVerificationError] = useState<string | null>(null);

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [isActivated, setIsActivated] = useState(false);

  useEffect(() => {
    // 1. Read token strictly from URL fragment (#token=...) to avoid transmission in server logs
    if (typeof window === 'undefined') return;

    const hash = window.location.hash;
    let rawToken: string | null = null;

    if (hash && hash.startsWith('#')) {
      const params = new URLSearchParams(hash.substring(1));
      rawToken = params.get('token');
    }

    // Immediate browser-history hygiene: strip fragment from browser URL immediately
    if (window.history && window.history.replaceState) {
      window.history.replaceState(null, '', window.location.pathname);
    }

    if (!rawToken || !rawToken.trim()) {
      setIsVerifying(false);
      setVerificationError(
        'No activation token found in URL fragment. Please ensure you clicked the full activation link provided by your school administration.'
      );
      return;
    }

    setToken(rawToken);

    // 2. Verify token with API
    apiFetch<VerificationData>('/api/v1/portal/auth/guardian/verify-invite', {
      method: 'POST',
      body: JSON.stringify({ token: rawToken }),
    })
      .then((res) => {
        if (res?.data?.valid) {
          setVerification(res.data);
        } else {
          setVerificationError('The invitation is invalid, has expired, or has already been used.');
        }
      })
      .catch((err) => {
        setVerificationError(
          err?.message || 'Failed to verify invitation. It may be expired or revoked.'
        );
      })
      .finally(() => {
        setIsVerifying(false);
      });
  }, []);

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    // Exact password validation - NEVER trim passwords
    if (!password) {
      setFormError('Password is required');
      return;
    }

    if (password.length < 8) {
      setFormError('Password must be at least 8 characters long');
      return;
    }

    if (password !== confirmPassword) {
      setFormError('Passwords do not match');
      return;
    }

    if (!token) {
      setFormError('Activation token is missing. Please reload the activation link.');
      return;
    }

    setIsSubmitting(true);

    try {
      await apiFetch<{ success: boolean; message: string }>('/api/v1/portal/auth/guardian/accept-invite', {
        method: 'POST',
        body: JSON.stringify({
          token,
          password,
        }),
      });

      setIsActivated(true);
    } catch (err: any) {
      setFormError(
        err?.message || 'Activation failed. Please contact your school administrator.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '1.5rem',
      background: 'radial-gradient(ellipse at top, #064E3B 0%, #06261E 40%, #030F0C 100%)',
      fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
      color: '#F8FAFC'
    }}>
      <div style={{
        width: '100%',
        maxWidth: '540px',
        background: 'rgba(15, 30, 26, 0.85)',
        backdropFilter: 'blur(16px)',
        border: '1px solid rgba(16, 185, 129, 0.25)',
        borderRadius: '16px',
        padding: '2.5rem',
        boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.7), 0 0 40px rgba(16, 185, 129, 0.1)'
      }}>
        {/* Header */}
        <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '64px',
            height: '64px',
            borderRadius: '16px',
            background: 'linear-gradient(135deg, #10B981 0%, #047857 100%)',
            boxShadow: '0 8px 16px rgba(16, 185, 129, 0.3)',
            marginBottom: '1.25rem'
          }}>
            <Shield size={32} color="#FFFFFF" />
          </div>
          <h1 style={{ fontSize: '1.75rem', fontWeight: 800, letterSpacing: '-0.025em', margin: 0, color: '#F0FDF4' }}>
            Guardian Portal Activation
          </h1>
          <p style={{ color: '#9CA3AF', fontSize: '0.875rem', marginTop: '0.5rem', lineHeight: '1.4' }}>
            Set up your secure password to access your wards&apos; academic records, attendance, and communications.
          </p>
        </div>

        {/* Loading State */}
        {isVerifying && (
          <div style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '3rem 0',
            gap: '1rem',
            color: '#10B981'
          }}>
            <Loader2 size={36} className="animate-spin" />
            <p style={{ color: '#9CA3AF', fontSize: '0.9rem' }}>Verifying your secure invitation token...</p>
          </div>
        )}

        {/* Verification Error */}
        {!isVerifying && verificationError && (
          <div style={{
            background: 'rgba(239, 68, 68, 0.1)',
            border: '1px solid rgba(239, 68, 68, 0.3)',
            borderRadius: '12px',
            padding: '1.25rem',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '0.875rem',
            marginBottom: '1.5rem'
          }}>
            <AlertCircle size={22} color="#F87171" style={{ flexShrink: 0, marginTop: '2px' }} />
            <div>
              <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 600, color: '#FCA5A5' }}>
                Activation Unavailable
              </h3>
              <p style={{ margin: '0.35rem 0 0', fontSize: '0.85rem', color: '#E5E7EB', lineHeight: '1.4' }}>
                {verificationError}
              </p>
            </div>
          </div>
        )}

        {/* Success / Activated State */}
        {isActivated && (
          <div style={{ textAlign: 'center', padding: '1rem 0' }}>
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '56px',
              height: '56px',
              borderRadius: '50%',
              background: 'rgba(16, 185, 129, 0.15)',
              border: '1px solid rgba(16, 185, 129, 0.3)',
              marginBottom: '1rem'
            }}>
              <CheckCircle2 size={32} color="#34D399" />
            </div>
            <h2 style={{ fontSize: '1.35rem', fontWeight: 700, margin: '0 0 0.5rem', color: '#F0FDF4' }}>
              Account Activated Successfully!
            </h2>
            <p style={{ color: '#9CA3AF', fontSize: '0.875rem', lineHeight: '1.5', margin: '0 0 1.5rem' }}>
              Your Guardian Portal credentials are now active. You may now log in to review your wards&apos; attendance, continuous assessment, and school updates.
            </p>
            <Link
              id="proceed-guardian-login-btn"
              href="/login"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem',
                width: '100%',
                padding: '0.85rem',
                background: 'linear-gradient(135deg, #10B981 0%, #059669 100%)',
                color: '#FFFFFF',
                borderRadius: '8px',
                fontWeight: 600,
                fontSize: '0.95rem',
                textDecoration: 'none',
                boxShadow: '0 4px 12px rgba(16, 185, 129, 0.3)'
              }}
            >
              <span>Proceed to Login</span>
              <ArrowRight size={18} />
            </Link>
          </div>
        )}

        {/* Form State */}
        {!isVerifying && !verificationError && !isActivated && verification && (
          <div>
            {/* Identity Banner */}
            <div style={{
              background: 'rgba(16, 185, 129, 0.08)',
              border: '1px solid rgba(16, 185, 129, 0.2)',
              borderRadius: '12px',
              padding: '1rem 1.25rem',
              marginBottom: '1.5rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.6rem'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', color: '#6EE7B7', fontSize: '0.85rem', fontWeight: 600 }}>
                <Building2 size={16} />
                <span>{verification.organizationName}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', color: '#F0FDF4', fontSize: '0.95rem', fontWeight: 700 }}>
                <Users size={16} color="#34D399" />
                <span>{verification.guardianName}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', color: '#9CA3AF', fontSize: '0.825rem' }}>
                <Mail size={15} />
                <span>{verification.email}</span>
              </div>

              {/* Linked Wards */}
              {verification.linkedWards && verification.linkedWards.length > 0 && (
                <div style={{ marginTop: '0.5rem', paddingTop: '0.6rem', borderTop: '1px solid rgba(16, 185, 129, 0.15)' }}>
                  <div style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: '#6EE7B7', fontWeight: 700, marginBottom: '0.4rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    <GraduationCap size={14} />
                    <span>Linked Student(s)</span>
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                    {verification.linkedWards.map(w => (
                      <span key={w.id} style={{
                        fontSize: '0.75rem',
                        padding: '2px 8px',
                        borderRadius: '4px',
                        background: 'rgba(16, 185, 129, 0.2)',
                        color: '#A7F3D0',
                        border: '1px solid rgba(16, 185, 129, 0.3)'
                      }}>
                        {w.name} ({w.studentNumber})
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Error Message */}
            {formError && (
              <div style={{
                background: 'rgba(239, 68, 68, 0.1)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                borderRadius: '8px',
                padding: '0.75rem 1rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                color: '#FCA5A5',
                fontSize: '0.85rem',
                marginBottom: '1.25rem'
              }}>
                <AlertCircle size={16} style={{ flexShrink: 0 }} />
                <span>{formError}</span>
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleActivate} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.825rem', fontWeight: 600, color: '#D1D5DB', marginBottom: '0.4rem' }}>
                  Create Password *
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    id="guardian-activation-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    style={{
                      width: '100%',
                      padding: '0.75rem 2.5rem 0.75rem 0.85rem',
                      borderRadius: '8px',
                      background: 'rgba(255, 255, 255, 0.05)',
                      border: '1px solid rgba(255, 255, 255, 0.15)',
                      color: '#FFFFFF',
                      fontSize: '0.9rem',
                      outline: 'none',
                      boxSizing: 'border-box'
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    style={{
                      position: 'absolute',
                      right: '0.75rem',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      color: '#9CA3AF',
                      cursor: 'pointer',
                      padding: 0
                    }}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.825rem', fontWeight: 600, color: '#D1D5DB', marginBottom: '0.4rem' }}>
                  Confirm Password *
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    id="guardian-activation-confirm-password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat your password"
                    style={{
                      width: '100%',
                      padding: '0.75rem 2.5rem 0.75rem 0.85rem',
                      borderRadius: '8px',
                      background: 'rgba(255, 255, 255, 0.05)',
                      border: '1px solid rgba(255, 255, 255, 0.15)',
                      color: '#FFFFFF',
                      fontSize: '0.9rem',
                      outline: 'none',
                      boxSizing: 'border-box'
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    style={{
                      position: 'absolute',
                      right: '0.75rem',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      color: '#9CA3AF',
                      cursor: 'pointer',
                      padding: 0
                    }}
                  >
                    {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <button
                id="submit-guardian-activation-btn"
                type="submit"
                disabled={isSubmitting}
                style={{
                  width: '100%',
                  padding: '0.85rem',
                  borderRadius: '8px',
                  background: 'linear-gradient(135deg, #10B981 0%, #059669 100%)',
                  border: 'none',
                  color: '#FFFFFF',
                  fontWeight: 600,
                  fontSize: '0.95rem',
                  cursor: isSubmitting ? 'not-allowed' : 'pointer',
                  opacity: isSubmitting ? 0.7 : 1,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.5rem',
                  marginTop: '0.5rem',
                  boxShadow: '0 4px 12px rgba(16, 185, 129, 0.3)'
                }}
              >
                {isSubmitting ? (
                  <>
                    <Loader2 size={18} className="animate-spin" />
                    <span>Activating Account...</span>
                  </>
                ) : (
                  <>
                    <Lock size={18} />
                    <span>Set Password & Activate Portal</span>
                  </>
                )}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
