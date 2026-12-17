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
  MapPin,
  UserCheck,
  Mail,
  Loader2,
  ArrowRight
} from 'lucide-react';

interface VerificationData {
  valid: boolean;
  schoolName: string;
  campusName: string;
  staffName: string;
  designation?: string | null;
  staffType?: string | null;
  roleCode?: string;
  roleLabel?: string;
  nominatedEmail: string;
  expiresAt: string;
}

export default function StaffActivationPage() {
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
    // 1. Read token strictly from URL fragment (#token=...) to avoid transmission in HTTP request logs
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
        'No activation token found in URL fragment. Please ensure you clicked the full activation link provided by your administrator.'
      );
      return;
    }

    setToken(rawToken);

    // 2. Verify token with API
    apiFetch<VerificationData>('/api/v1/staff/invitations/verify', {
      method: 'POST',
      body: JSON.stringify({ token: rawToken }),
    })
      .then((res) => {
        if (res?.data?.valid) {
          setVerification(res.data);
        } else {
          setVerificationError('The activation invitation is invalid, has expired, or has already been used.');
        }
      })
      .catch((err) => {
        setVerificationError(
          err?.message || 'Failed to verify activation invitation. It may be expired or revoked.'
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
      await apiFetch<{ success: boolean; message: string }>('/api/v1/staff/invitations/activate', {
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
      background: 'radial-gradient(ellipse at top, #1E1B4B 0%, #0F172A 50%, #030712 100%)',
      fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
      color: '#F8FAFC'
    }}>
      <div style={{
        width: '100%',
        maxWidth: '520px',
        background: 'rgba(15, 23, 42, 0.85)',
        backdropFilter: 'blur(20px)',
        border: '1px solid rgba(255, 255, 255, 0.12)',
        borderRadius: '16px',
        boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.6), 0 0 40px rgba(99, 102, 241, 0.1)',
        padding: '2.25rem',
      }}>
        {/* Header Branding */}
        <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '56px',
            height: '56px',
            borderRadius: '14px',
            background: 'linear-gradient(135deg, #4F46E5 0%, #06B6D4 100%)',
            boxShadow: '0 10px 20px -5px rgba(79, 70, 229, 0.5)',
            marginBottom: '1rem'
          }}>
            <Shield size={30} color="#FFFFFF" />
          </div>
          <h1 style={{ fontSize: '1.5rem', fontWeight: 800, letterSpacing: '-0.025em', margin: '0 0 0.5rem 0' }}>
            Staff Account Activation
          </h1>
          <p style={{ color: '#94A3B8', fontSize: '0.9rem', margin: 0 }}>
            SchoolOS Institutional Portal
          </p>
        </div>

        {/* State 1: Verifying Token */}
        {isVerifying && (
          <div style={{ textAlign: 'center', padding: '3rem 1rem' }}>
            <Loader2 size={36} color="#6366F1" className="animate-spin" style={{ margin: '0 auto 1rem auto' }} />
            <p style={{ color: '#CBD5E1', fontSize: '0.95rem' }}>Verifying activation invitation...</p>
          </div>
        )}

        {/* State 2: Verification Error */}
        {!isVerifying && verificationError && (
          <div style={{
            padding: '1.5rem',
            borderRadius: '12px',
            background: 'rgba(239, 68, 68, 0.1)',
            border: '1px solid rgba(239, 68, 68, 0.3)',
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem',
            textAlign: 'center'
          }}>
            <div style={{ display: 'inline-flex', alignSelf: 'center', color: '#F87171' }}>
              <AlertCircle size={40} />
            </div>
            <div>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 700, color: '#F87171', margin: '0 0 0.5rem 0' }}>
                Activation Link Invalid
              </h3>
              <p style={{ color: '#E2E8F0', fontSize: '0.85rem', lineHeight: 1.5, margin: 0 }}>
                {verificationError}
              </p>
            </div>
            <Link
              href="/login"
              style={{
                marginTop: '0.5rem',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem',
                padding: '0.75rem 1.25rem',
                borderRadius: '8px',
                background: 'rgba(255, 255, 255, 0.08)',
                color: '#F8FAFC',
                textDecoration: 'none',
                fontSize: '0.9rem',
                fontWeight: 600,
              }}
            >
              Return to Sign In
            </Link>
          </div>
        )}

        {/* State 3: Successfully Activated */}
        {!isVerifying && isActivated && (
          <div style={{
            padding: '2rem 1.5rem',
            borderRadius: '12px',
            background: 'rgba(16, 185, 129, 0.1)',
            border: '1px solid rgba(16, 185, 129, 0.3)',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.25rem',
            textAlign: 'center'
          }}>
            <div style={{ display: 'inline-flex', alignSelf: 'center', color: '#34D399' }}>
              <CheckCircle2 size={48} />
            </div>
            <div>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 800, color: '#34D399', margin: '0 0 0.5rem 0' }}>
                Account Successfully Activated
              </h2>
              <p style={{ color: '#CBD5E1', fontSize: '0.9rem', lineHeight: 1.6, margin: 0 }}>
                Your institutional login credentials have been established. You are allocated to{' '}
                <strong>{verification?.campusName}</strong> with{' '}
                <strong>{verification?.roleLabel || verification?.roleCode || 'staff'}</strong> portal access.
              </p>
            </div>
            <Link
              id="proceed-to-login-btn"
              href="/login"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem',
                padding: '0.85rem 1.5rem',
                borderRadius: '10px',
                background: 'linear-gradient(135deg, #10B981 0%, #059669 100%)',
                color: '#FFFFFF',
                textDecoration: 'none',
                fontWeight: 700,
                fontSize: '0.95rem',
                boxShadow: '0 10px 15px -3px rgba(16, 185, 129, 0.4)',
                marginTop: '0.5rem'
              }}
            >
              <span>Proceed to Sign In</span>
              <ArrowRight size={18} />
            </Link>
          </div>
        )}

        {/* State 4: Token Verified — Password Setup Form */}
        {!isVerifying && !verificationError && !isActivated && verification && (
          <div>
            {/* Identity Context Card */}
            <div style={{
              background: 'rgba(255, 255, 255, 0.04)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              borderRadius: '12px',
              padding: '1.25rem',
              marginBottom: '1.75rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <Building2 size={18} color="#818CF8" />
                <span style={{ fontSize: '0.9rem', fontWeight: 700, color: '#F1F5F9' }}>
                  {verification.schoolName}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <MapPin size={18} color="#2DD4BF" />
                <span style={{ fontSize: '0.85rem', color: '#E2E8F0' }}>
                  {verification.campusName} (Primary Campus)
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <UserCheck size={18} color="#FBBF24" />
                <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#F1F5F9' }}>
                  {verification.staffName}
                  {verification.designation ? ` • ${verification.designation}` : ''}
                </span>
                <span style={{
                  fontSize: '0.7rem',
                  padding: '2px 8px',
                  borderRadius: '12px',
                  background: 'rgba(99, 102, 241, 0.2)',
                  color: '#A5B4FC',
                  fontWeight: 700
                }}>
                  {verification.roleCode || verification.roleLabel || 'STAFF'}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', borderTop: '1px solid rgba(255, 255, 255, 0.06)', paddingTop: '0.6rem' }}>
                <Mail size={16} color="#94A3B8" />
                <span style={{ fontSize: '0.85rem', color: '#94A3B8' }}>
                  Nominated Login: <strong style={{ color: '#F8FAFC' }}>{verification.nominatedEmail}</strong>
                </span>
              </div>
            </div>

            {/* Error banner */}
            {formError && (
              <div style={{
                padding: '0.75rem 1rem',
                borderRadius: '8px',
                background: 'rgba(239, 68, 68, 0.15)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                color: '#FCA5A5',
                fontSize: '0.85rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                marginBottom: '1.25rem'
              }}>
                <AlertCircle size={16} />
                <span>{formError}</span>
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleActivate} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#CBD5E1', marginBottom: '0.4rem' }}>
                  Create New Password *
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    id="activation-password-input"
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min 8 characters (exact, un-trimmed)"
                    style={{
                      width: '100%',
                      padding: '0.75rem 2.75rem 0.75rem 1rem',
                      background: 'rgba(2, 6, 23, 0.7)',
                      border: '1px solid rgba(255, 255, 255, 0.15)',
                      borderRadius: '10px',
                      color: '#FFFFFF',
                      fontSize: '0.9rem',
                      outline: 'none',
                      boxSizing: 'border-box'
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    tabIndex={-1}
                    style={{
                      position: 'absolute',
                      right: '0.75rem',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      color: '#94A3B8',
                      cursor: 'pointer',
                      padding: '0.25rem'
                    }}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#CBD5E1', marginBottom: '0.4rem' }}>
                  Confirm New Password *
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    id="activation-confirm-password-input"
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat password exactly"
                    style={{
                      width: '100%',
                      padding: '0.75rem 2.75rem 0.75rem 1rem',
                      background: 'rgba(2, 6, 23, 0.7)',
                      border: '1px solid rgba(255, 255, 255, 0.15)',
                      borderRadius: '10px',
                      color: '#FFFFFF',
                      fontSize: '0.9rem',
                      outline: 'none',
                      boxSizing: 'border-box'
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    tabIndex={-1}
                    style={{
                      position: 'absolute',
                      right: '0.75rem',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      color: '#94A3B8',
                      cursor: 'pointer',
                      padding: '0.25rem'
                    }}
                  >
                    {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <div style={{ fontSize: '0.75rem', color: '#94A3B8', lineHeight: 1.4 }}>
                Password policy: Minimum 8 characters. Passwords are saved with exact byte preservation using Argon2id.
              </div>

              <button
                id="activate-submit-btn"
                type="submit"
                disabled={isSubmitting}
                style={{
                  width: '100%',
                  padding: '0.85rem',
                  borderRadius: '10px',
                  background: isSubmitting ? '#4B5563' : 'linear-gradient(135deg, #4F46E5 0%, #06B6D4 100%)',
                  color: '#FFFFFF',
                  border: 'none',
                  fontWeight: 700,
                  fontSize: '0.95rem',
                  cursor: isSubmitting ? 'not-allowed' : 'pointer',
                  boxShadow: '0 10px 20px -5px rgba(79, 70, 229, 0.4)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.5rem',
                  marginTop: '0.5rem'
                }}
              >
                {isSubmitting ? (
                  <>
                    <Loader2 size={18} className="animate-spin" />
                    <span>Activating Account...</span>
                  </>
                ) : (
                  <span>Activate Account & Complete Setup</span>
                )}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
