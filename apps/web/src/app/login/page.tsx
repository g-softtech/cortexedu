'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/auth-context';
import { apiFetch, sanitizeReturnTo } from '@/lib/api-client';
import { Shield, Lock, Mail, Eye, EyeOff, ArrowRight, Loader2, AlertCircle, Sparkles } from 'lucide-react';

interface DevTestAccount {
  id: string;
  label: string;
  roleBadge: string;
  roleDescription: string;
  email: string;
  password: string;
  isDefault: boolean;
}

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [sessionExpired, setSessionExpired] = useState(false);
  const [returnTo, setReturnTo] = useState<string | null>(null);
  const [testAccounts, setTestAccounts] = useState<DevTestAccount[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');

  const { login } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('expired') === '1') {
        setSessionExpired(true);
      }
      setReturnTo(sanitizeReturnTo(params.get('returnTo')));
    }
  }, []);

  // Load verified test accounts in development only
  useEffect(() => {
    // Next.js replaces process.env.NODE_ENV with 'production' at build time.
    // In production builds, this entire branch is eliminated by dead-code elimination.
    if (process.env.NODE_ENV !== 'production') {
      fetch('/api/dev/test-accounts')
        .then((res) => {
          if (!res.ok) return null;
          return res.json();
        })
        .then((data) => {
          if (data?.testAccounts && Array.isArray(data.testAccounts)) {
            setTestAccounts(data.testAccounts);
            // Default prefill: Authorized School Administrator test account
            const defaultAccount =
              data.testAccounts.find((a: DevTestAccount) => a.isDefault) ||
              data.testAccounts[0];
            if (defaultAccount) {
              setEmail(defaultAccount.email);
              setPassword(defaultAccount.password);
              setSelectedAccountId(defaultAccount.id);
            }
          }
        })
        .catch(() => {
          // Non-blocking in dev if endpoint is unavailable
        });
    }
  }, []);

  const handleSelectTestAccount = (account: DevTestAccount) => {
    setEmail(account.email);
    setPassword(account.password);
    setSelectedAccountId(account.id);
    setError('');
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);

    try {
      const rawInput = email.trim();
      const loginEmail = rawInput.includes('@')
        ? rawInput
        : `${rawInput.toLowerCase().replace(/[^a-z0-9]/g, '_')}@student.portal.internal`;

      const res = await apiFetch<{ accessToken: string; user: any }>('api/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: loginEmail, password }),
      });

      if (res.data?.accessToken) {
        const identity = await login(res.data.accessToken);
        const safeReturn = sanitizeReturnTo(returnTo);
        router.push(safeReturn || identity.redirectUrl || '/dashboard');
      } else {
        setError('Login failed: Authentication token missing');
      }
    } catch (err: any) {
      setError(err.message || 'Invalid credentials or connection error');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <main style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '2rem 1rem',
      background: 'radial-gradient(ellipse at top, #0F2744 0%, #070B14 70%)'
    }}>
      <div className="glass-panel" style={{
        width: '100%',
        maxWidth: '520px',
        padding: '2.5rem 2rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '1.5rem',
        animation: 'fadeIn 0.5s ease'
      }}>
        {/* Brand Header */}
        <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.75rem' }}>
          <div style={{
            width: '56px',
            height: '56px',
            borderRadius: '14px',
            background: 'linear-gradient(135deg, rgba(217, 119, 6, 0.2) 0%, rgba(13, 148, 136, 0.2) 100%)',
            border: '1px solid rgba(245, 158, 11, 0.3)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 0 20px rgba(245, 158, 11, 0.15)'
          }}>
            <Shield size={28} color="#F59E0B" />
          </div>

          <div>
            <h1 style={{ fontSize: '1.85rem', fontWeight: 800, marginBottom: '0.25rem' }}>
              School<span className="gold-gradient-text">OS</span>
            </h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
              Enterprise Tenancy &bull; School &bull; Campus Authentication
            </p>
          </div>
        </div>

        {/* Session Expired Notice */}
        {sessionExpired && !error && (
          <div
            role="status"
            style={{
              padding: '0.75rem 1rem',
              borderRadius: '10px',
              background: 'rgba(245, 158, 11, 0.14)',
              border: '1px solid rgba(245, 158, 11, 0.45)',
              color: '#FCD34D',
              fontSize: '0.84rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.55rem',
            }}
          >
            <AlertCircle size={16} />
            <span>Your session expired. Please sign in again to continue.</span>
          </div>
        )}

        {/* Development-Only Test Accounts Selector */}
        {process.env.NODE_ENV !== 'production' && testAccounts.length > 0 && (
          <section
            id="dev-test-accounts-selector"
            aria-label="Development Test Account Selector"
            style={{
              background: 'rgba(13, 148, 136, 0.08)',
              border: '1px solid rgba(20, 184, 166, 0.35)',
              borderRadius: '12px',
              padding: '0.85rem 1rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.65rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', color: '#2DD4BF', fontSize: '0.78rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                <Sparkles size={14} />
                <span>Test Accounts (Local Dev Only)</span>
              </div>
              <span style={{ fontSize: '0.68rem', color: 'var(--teal-accent)', background: 'rgba(13, 148, 136, 0.2)', padding: '2px 7px', borderRadius: '4px', fontWeight: 600 }}>
                Auto-Prefilled
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.5rem' }}>
              {testAccounts.map((account) => {
                const isSelected = selectedAccountId === account.id;
                return (
                  <button
                    key={account.id}
                    type="button"
                    id={`select-test-account-${account.id}`}
                    onClick={() => handleSelectTestAccount(account)}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'flex-start',
                      textAlign: 'left',
                      padding: '0.65rem 0.85rem',
                      borderRadius: '8px',
                      cursor: 'pointer',
                      border: isSelected
                        ? '1.5px solid #2DD4BF'
                        : '1px solid rgba(255, 255, 255, 0.1)',
                      background: isSelected
                        ? 'rgba(13, 148, 136, 0.22)'
                        : 'rgba(255, 255, 255, 0.03)',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', marginBottom: '0.25rem' }}>
                      <span style={{ fontWeight: 700, fontSize: '0.84rem', color: isSelected ? '#5EEAD4' : 'var(--text-primary)' }}>
                        {account.label}
                      </span>
                      <span style={{
                        fontSize: '0.65rem',
                        fontWeight: 600,
                        padding: '1px 6px',
                        borderRadius: '4px',
                        background: isSelected ? 'rgba(94, 234, 212, 0.25)' : 'rgba(255, 255, 255, 0.08)',
                        color: isSelected ? '#5EEAD4' : 'var(--text-secondary)',
                      }}>
                        {account.roleBadge}
                      </span>
                    </div>
                    <span style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', lineHeight: 1.25 }}>
                      {account.roleDescription}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Error Notification */}
        {error && (
          <div id="login-error-alert" style={{
            background: 'var(--danger-bg)',
            border: '1px solid var(--danger)',
            color: '#FCA5A5',
            padding: '0.75rem 1rem',
            borderRadius: '10px',
            fontSize: '0.85rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem'
          }}>
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        {/* Login Form */}
        <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div>
            <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
              Work Email Address or Student ID
            </label>
            <div className="input-container">
              <Mail size={18} className="input-icon" />
              <input
                id="login-email-input"
                type="text"
                required
                className="input-field"
                placeholder="name@schoolos.test or SOAT/2026/0002"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setSelectedAccountId('');
                }}
              />
            </div>
          </div>

          <div>
            <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-secondary)' }}>
              Password
            </label>
            <div className="input-container">
              <Lock size={18} className="input-icon" />
              <input
                id="login-password-input"
                type={showPassword ? 'text' : 'password'}
                required
                className="input-field"
                placeholder="Enter password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setSelectedAccountId('');
                }}
              />
              <button
                type="button"
                id="toggle-password-visibility"
                onClick={() => setShowPassword(!showPassword)}
                className="password-toggle"
                title={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <button
            id="login-submit-btn"
            type="submit"
            disabled={isLoading}
            className="btn-primary"
            style={{ marginTop: '0.5rem' }}
          >
            {isLoading ? (
              <>
                <Loader2 size={18} className="animate-spin" />
                <span>Authenticating...</span>
              </>
            ) : (
              <>
                <span>Sign In to SchoolOS</span>
                <ArrowRight size={18} />
              </>
            )}
          </button>
        </form>

        <div style={{ textAlign: 'center', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
          Have a Student Activation Slip?{' '}
          <a
            href="/activate/student"
            style={{ color: '#F59E0B', fontWeight: 600, textDecoration: 'underline' }}
          >
            Activate Account
          </a>
        </div>

        <div style={{ textAlign: 'center', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
          Onboarding a new school?{' '}
          <a
            href="/apply"
            style={{ color: 'var(--teal-glow, #2DD4BF)', fontWeight: 600, textDecoration: 'underline' }}
          >
            Apply for SchoolOS
          </a>
          {' • '}
          <a
            href="/apply/status"
            style={{ color: 'var(--text-secondary)', fontWeight: 500, textDecoration: 'underline' }}
          >
            Track Application
          </a>
        </div>

        <div style={{ textAlign: 'center', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
          SchoolOS v2 Greenfield Platform &bull; Enterprise Multi-Campus Edition &bull; Port 3005
        </div>
      </div>
    </main>
  );
}
