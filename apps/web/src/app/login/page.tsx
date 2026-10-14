'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/auth-context';
import { apiFetch } from '@/lib/api-client';
import { Shield, Lock, Mail, Eye, EyeOff, ArrowRight, Loader2, AlertCircle, Sparkles } from 'lucide-react';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const { login } = useAuth();
  const router = useRouter();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsLoading(true);

    try {
      const res = await apiFetch<{ accessToken: string; user: any }>('api/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), password }),
      });

      if (res.data?.accessToken) {
        const identity = await login(res.data.accessToken);
        router.push(identity.redirectUrl || '/dashboard');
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
        maxWidth: '480px',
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

        {/* Demo Credentials Quick-Fill Pills */}
        <div style={{
          background: 'rgba(13, 148, 136, 0.08)',
          border: '1px dashed var(--teal-primary)',
          borderRadius: '10px',
          padding: '0.75rem',
          fontSize: '0.8rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.4rem'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: 'var(--teal-accent)', fontWeight: 600 }}>
            <Sparkles size={14} /> Quick Demo Accounts (Tenant &rarr; School &rarr; Campus):
          </div>
          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              id="fill-super-admin"
              onClick={() => { setEmail('admin@schoolos.test'); setPassword('Password123!'); }}
              style={{
                background: 'rgba(255, 255, 255, 0.06)',
                border: '1px solid var(--border-subtle)',
                color: '#FDE68A',
                padding: '3px 8px',
                borderRadius: '6px',
                cursor: 'pointer',
                fontSize: '0.75rem',
                fontWeight: 600
              }}
            >
              Super Admin
            </button>
            <button
              type="button"
              id="fill-tenant-admin"
              onClick={() => { setEmail('tenant.admin@schoolos.test'); setPassword('Password123!'); }}
              style={{
                background: 'rgba(255, 255, 255, 0.06)',
                border: '1px solid var(--border-subtle)',
                color: '#5EEAD4',
                padding: '3px 8px',
                borderRadius: '6px',
                cursor: 'pointer',
                fontSize: '0.75rem',
                fontWeight: 600
              }}
            >
              Tenant Admin (Org-Wide)
            </button>
            <button
              type="button"
              id="fill-school-admin"
              onClick={() => { setEmail('school.admin@schoolos.test'); setPassword('Password123!'); }}
              style={{
                background: 'rgba(255, 255, 255, 0.06)',
                border: '1px solid var(--border-subtle)',
                color: '#93C5FD',
                padding: '3px 8px',
                borderRadius: '6px',
                cursor: 'pointer',
                fontSize: '0.75rem',
                fontWeight: 600
              }}
            >
              School Admin (School-Wide)
            </button>
            <button
              type="button"
              id="fill-campus-teacher"
              onClick={() => { setEmail('campus.teacher@schoolos.test'); setPassword('Password123!'); }}
              style={{
                background: 'rgba(255, 255, 255, 0.06)',
                border: '1px solid var(--border-subtle)',
                color: '#C4B5FD',
                padding: '3px 8px',
                borderRadius: '6px',
                cursor: 'pointer',
                fontSize: '0.75rem',
                fontWeight: 600
              }}
            >
              Campus Teacher (North Wing)
            </button>
            <button
              type="button"
              id="fill-suspended"
              onClick={() => { setEmail('suspended@schoolos.test'); setPassword('Password123!'); }}
              style={{
                background: 'rgba(239, 68, 68, 0.15)',
                border: '1px solid rgba(239, 68, 68, 0.4)',
                color: '#FCA5A5',
                padding: '3px 8px',
                borderRadius: '6px',
                cursor: 'pointer',
                fontSize: '0.75rem',
                fontWeight: 600
              }}
            >
              Suspended Account
            </button>
          </div>
        </div>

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
              Work Email Address
            </label>
            <div className="input-container">
              <Mail size={18} className="input-icon" />
              <input
                id="login-email-input"
                type="email"
                required
                className="input-field"
                placeholder="name@schoolos.test"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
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
                onChange={(e) => setPassword(e.target.value)}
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

        <div style={{ textAlign: 'center', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
          Connected to Greenfield API &bull; Port 3005 &bull; Database: schoolos_v2_dev
        </div>
      </div>
    </main>
  );
}
