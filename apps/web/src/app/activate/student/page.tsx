'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/api-client';
import {
  KeyRound,
  ShieldCheck,
  Lock,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  GraduationCap,
  ArrowRight,
  ArrowLeft,
  Ticket,
  Loader2,
} from 'lucide-react';

interface SlipValidationResult {
  valid: boolean;
  studentName?: string;
  studentNumber?: string;
  schoolName?: string;
  purpose?: string;
  expiresAt?: string;
  error?: string;
}

export default function StudentActivationPage() {
  const [step, setStep] = useState<'VALIDATE_PIN' | 'SET_PASSWORD' | 'SUCCESS'>('VALIDATE_PIN');

  // Step 1: Reference Code & PIN
  const [referenceCode, setReferenceCode] = useState('');
  const [pin, setPin] = useState('');
  const [isValidating, setIsValidating] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [slipInfo, setSlipInfo] = useState<SlipValidationResult | null>(null);

  // Step 2: Password Setting
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  // Handle Step 1 Verification
  const handleVerifySlip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!referenceCode.trim() || !pin.trim()) {
      setValidationError('Please enter both the Reference Code and the 6-character PIN from your slip.');
      return;
    }

    setIsValidating(true);
    setValidationError(null);

    try {
      const res = await apiFetch<SlipValidationResult>(
        'api/v1/portal/student/activation/verify',
        {
          method: 'POST',
          body: JSON.stringify({
            referenceCode: referenceCode.trim().toUpperCase(),
            pin: pin.trim().toUpperCase(),
          }),
        }
      );

      if (res.success && res.data?.valid) {
        setSlipInfo(res.data);
        setStep('SET_PASSWORD');
      } else {
        setValidationError(
          res.message || res.data?.error || 'Invalid Reference Code or PIN. Please check your activation slip.'
        );
      }
    } catch (err: any) {
      setValidationError(err?.message || 'Verification service temporarily unavailable.');
    } finally {
      setIsValidating(false);
    }
  };

  // Handle Step 2 Complete Activation
  const handleCompleteActivation = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);

    if (password.length < 8) {
      setPasswordError('Password must be at least 8 characters long.');
      return;
    }
    if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
      setPasswordError('Password must contain at least one letter and one number.');
      return;
    }
    if (password !== confirmPassword) {
      setPasswordError('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await apiFetch<{ success: boolean; message?: string }>(
        'api/v1/portal/student/activation/complete',
        {
          method: 'POST',
          body: JSON.stringify({
            referenceCode: referenceCode.trim().toUpperCase(),
            pin: pin.trim().toUpperCase(),
            password,
            confirmPassword,
          }),
        }
      );

      if (res.success) {
        setStep('SUCCESS');
      } else {
        setPasswordError(res.message || 'Activation failed. Please check your credentials and try again.');
      }
    } catch (err: any) {
      setPasswordError(err?.message || 'Error completing account activation.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const hasMinLength = password.length >= 8;
  const hasLetterAndNumber = /[A-Za-z]/.test(password) && /\d/.test(password);
  const passwordsMatch = confirmPassword.length > 0 && password === confirmPassword;

  return (
    <main
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '2rem 1rem',
        background: 'radial-gradient(ellipse at top, #0F2744 0%, #070B14 70%)',
      }}
    >
      <div
        className="glass-panel"
        style={{
          width: '100%',
          maxWidth: '520px',
          padding: '2.25rem 2rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1.35rem',
        }}
      >
        {/* Header */}
        <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.65rem' }}>
          <div
            style={{
              width: '54px',
              height: '54px',
              borderRadius: '14px',
              background: 'linear-gradient(135deg, rgba(168, 85, 247, 0.25) 0%, rgba(245, 158, 11, 0.2) 100%)',
              border: '1px solid rgba(168, 85, 247, 0.4)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 0 20px rgba(168, 85, 247, 0.18)',
            }}
          >
            <GraduationCap size={26} color="#C084FC" />
          </div>

          <div>
            <h1 style={{ fontSize: '1.65rem', fontWeight: 800, marginBottom: '0.2rem' }}>
              Student Portal <span className="gold-gradient-text">Activation</span>
            </h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Optional independent student portal access for SchoolOS v2
            </p>
          </div>
        </div>

        {/* Step Progress Indicator */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: '0.5rem',
            fontSize: '0.75rem',
            fontWeight: 600,
          }}
        >
          {[
            { key: 'VALIDATE_PIN', label: '1. Verify Slip' },
            { key: 'SET_PASSWORD', label: '2. Set Password' },
            { key: 'SUCCESS', label: '3. Activated' },
          ].map((item, idx) => {
            const stepOrder = { VALIDATE_PIN: 0, SET_PASSWORD: 1, SUCCESS: 2 };
            const currentIdx = stepOrder[step];
            const isActive = idx === currentIdx;
            const isDone = idx < currentIdx;
            return (
              <div
                key={item.key}
                style={{
                  textAlign: 'center',
                  padding: '0.45rem 0.5rem',
                  borderRadius: '8px',
                  border: isActive
                    ? '1px solid rgba(245, 158, 11, 0.5)'
                    : isDone
                      ? '1px solid rgba(16, 185, 129, 0.4)'
                      : '1px solid rgba(255, 255, 255, 0.08)',
                  background: isActive
                    ? 'rgba(245, 158, 11, 0.12)'
                    : isDone
                      ? 'rgba(16, 185, 129, 0.1)'
                      : 'rgba(255, 255, 255, 0.02)',
                  color: isActive ? '#FBBF24' : isDone ? '#34D399' : 'var(--text-muted)',
                }}
              >
                {item.label}
              </div>
            );
          })}
        </div>

        {/* Governance Notice */}
        <div
          style={{
            padding: '0.8rem 1rem',
            borderRadius: '10px',
            background: 'rgba(168, 85, 247, 0.08)',
            border: '1px solid rgba(168, 85, 247, 0.25)',
            fontSize: '0.8rem',
            lineHeight: 1.45,
            color: 'var(--text-secondary)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontWeight: 700, color: '#D8B4FE', marginBottom: '0.2rem' }}>
            <ShieldCheck size={15} />
            <span>Independent &amp; Optional Access</span>
          </div>
          <span>
            Student logins are optional and age-appropriate. Your parent or guardian continues to manage all official school matters through their Guardian Portal.
          </span>
        </div>

        {/* STEP 1: VALIDATE SLIP */}
        {step === 'VALIDATE_PIN' && (
          <form onSubmit={handleVerifySlip} style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
            {validationError && (
              <div
                style={{
                  padding: '0.75rem 1rem',
                  borderRadius: '8px',
                  background: 'rgba(239, 68, 68, 0.12)',
                  border: '1px solid rgba(239, 68, 68, 0.35)',
                  color: '#FCA5A5',
                  fontSize: '0.84rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                }}
              >
                <AlertCircle size={16} style={{ flexShrink: 0 }} />
                <span>{validationError}</span>
              </div>
            )}

            <div>
              <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                Slip Reference Code
              </label>
              <div className="input-container">
                <Ticket size={18} className="input-icon" />
                <input
                  type="text"
                  required
                  placeholder="e.g. ACT-MX3F9KIT-2ND4"
                  value={referenceCode}
                  onChange={(e) => setReferenceCode(e.target.value.toUpperCase())}
                  className="input-field"
                  style={{ fontFamily: 'monospace', textTransform: 'uppercase', letterSpacing: '0.04em' }}
                />
              </div>
              <span style={{ display: 'block', marginTop: '0.35rem', fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                Found in the top-right corner of your printed activation slip.
              </span>
            </div>

            <div>
              <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                6-Character Activation PIN
              </label>
              <div className="input-container">
                <KeyRound size={18} className="input-icon" />
                <input
                  type="text"
                  required
                  maxLength={6}
                  placeholder="e.g. ZWKV94"
                  value={pin}
                  onChange={(e) => setPin(e.target.value.toUpperCase())}
                  className="input-field"
                  style={{
                    fontFamily: 'monospace',
                    fontSize: '1.1rem',
                    fontWeight: 700,
                    letterSpacing: '0.28em',
                    textTransform: 'uppercase',
                  }}
                />
              </div>
              <span style={{ display: 'block', marginTop: '0.35rem', fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                Protected: Locked after 5 consecutive incorrect attempts.
              </span>
            </div>

            <button type="submit" disabled={isValidating} className="btn-primary" style={{ marginTop: '0.25rem' }}>
              {isValidating ? (
                <>
                  <Loader2 size={18} className="animate-spin" />
                  <span>Verifying PIN...</span>
                </>
              ) : (
                <>
                  <span>Verify Activation Slip</span>
                  <ArrowRight size={18} />
                </>
              )}
            </button>
          </form>
        )}

        {/* STEP 2: SET PASSWORD */}
        {step === 'SET_PASSWORD' && (
          <form onSubmit={handleCompleteActivation} style={{ display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
            {passwordError && (
              <div
                style={{
                  padding: '0.75rem 1rem',
                  borderRadius: '8px',
                  background: 'rgba(239, 68, 68, 0.12)',
                  border: '1px solid rgba(239, 68, 68, 0.35)',
                  color: '#FCA5A5',
                  fontSize: '0.84rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                }}
              >
                <AlertCircle size={16} style={{ flexShrink: 0 }} />
                <span>{passwordError}</span>
              </div>
            )}

            {/* Confirmed Student Card */}
            <div
              style={{
                padding: '0.85rem 1rem',
                borderRadius: '10px',
                background: 'rgba(16, 185, 129, 0.08)',
                border: '1px solid rgba(16, 185, 129, 0.3)',
              }}
            >
              <div style={{ fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#34D399' }}>
                Confirmed Student
              </div>
              <div style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: '0.2rem' }}>
                {slipInfo?.studentName}
              </div>
              <div style={{ fontSize: '0.8rem', fontFamily: 'monospace', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>
                Student ID: <strong>{slipInfo?.studentNumber}</strong> &bull; {slipInfo?.schoolName}
              </div>
            </div>

            <div>
              <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                Create Private Password
              </label>
              <div className="input-container">
                <Lock size={18} className="input-icon" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  placeholder="At least 8 characters with letters & numbers"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="input-field"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="password-toggle"
                  title={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <div>
              <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
                Confirm Private Password
              </label>
              <div className="input-container">
                <Lock size={18} className="input-icon" />
                <input
                  type={showConfirmPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  placeholder="Repeat your password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="input-field"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  className="password-toggle"
                  title={showConfirmPassword ? 'Hide password' : 'Show password'}
                >
                  {showConfirmPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            {/* Password checklist */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem 1rem', fontSize: '0.75rem' }}>
              <span style={{ color: hasMinLength ? '#34D399' : 'var(--text-muted)' }}>
                {hasMinLength ? '✓' : '○'} 8+ characters
              </span>
              <span style={{ color: hasLetterAndNumber ? '#34D399' : 'var(--text-muted)' }}>
                {hasLetterAndNumber ? '✓' : '○'} Letters &amp; numbers
              </span>
              <span style={{ color: passwordsMatch ? '#34D399' : 'var(--text-muted)' }}>
                {passwordsMatch ? '✓' : '○'} Passwords match
              </span>
            </div>

            <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.25rem' }}>
              <button
                type="button"
                onClick={() => {
                  setPasswordError(null);
                  setStep('VALIDATE_PIN');
                }}
                disabled={isSubmitting}
                style={{
                  padding: '0.75rem 1.1rem',
                  borderRadius: '10px',
                  border: '1px solid rgba(255, 255, 255, 0.14)',
                  background: 'rgba(255, 255, 255, 0.04)',
                  color: 'var(--text-secondary)',
                  fontSize: '0.9rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                }}
              >
                <ArrowLeft size={16} />
                <span>Back</span>
              </button>
              <button type="submit" disabled={isSubmitting} className="btn-primary" style={{ flex: 1 }}>
                {isSubmitting ? (
                  <>
                    <Loader2 size={18} className="animate-spin" />
                    <span>Activating Account...</span>
                  </>
                ) : (
                  <>
                    <span>Complete Activation</span>
                    <ArrowRight size={18} />
                  </>
                )}
              </button>
            </div>
          </form>
        )}

        {/* STEP 3: SUCCESS */}
        {step === 'SUCCESS' && (
          <div style={{ textAlign: 'center', padding: '0.75rem 0', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.85rem' }}>
            <div
              style={{
                width: '56px',
                height: '56px',
                borderRadius: '16px',
                background: 'rgba(16, 185, 129, 0.15)',
                border: '1px solid rgba(16, 185, 129, 0.35)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <CheckCircle2 size={30} color="#34D399" />
            </div>
            <h3 style={{ fontSize: '1.2rem', fontWeight: 800 }}>
              Account Successfully Activated!
            </h3>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.5, maxWidth: '400px' }}>
              Your Student Portal account is ready. Sign in using your Student ID{' '}
              <strong style={{ color: '#FBBF24', fontFamily: 'monospace' }}>
                {slipInfo?.studentNumber || referenceCode}
              </strong>{' '}
              and the password you just created.
            </p>
            <Link
              href="/login"
              className="btn-primary"
              style={{ textDecoration: 'none', marginTop: '0.35rem', paddingInline: '1.75rem' }}
            >
              <span>Proceed to Login</span>
              <ArrowRight size={18} />
            </Link>
          </div>
        )}

        {/* Footer */}
        <div style={{ textAlign: 'center', paddingTop: '0.25rem', borderTop: '1px solid rgba(255, 255, 255, 0.06)' }}>
          <Link
            href="/login"
            style={{ fontSize: '0.82rem', color: 'var(--text-muted)', textDecoration: 'none', fontWeight: 500 }}
          >
            &larr; Return to Standard Portal Login
          </Link>
        </div>
      </div>
    </main>
  );
}
