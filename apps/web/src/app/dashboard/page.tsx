'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/auth-context';
import { apiFetch } from '@/lib/api-client';
import { Shield, Building2, School, LogOut, CheckCircle2, User, Layers } from 'lucide-react';

export default function DashboardPage() {
  const { user, isAuthenticated, isLoading, logout } = useAuth();
  const [workspaces, setWorkspaces] = useState<any[]>([]);
  const [isFetchingWorkspaces, setIsFetchingWorkspaces] = useState(true);
  const router = useRouter();

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.push('/login');
      return;
    }

    if (isAuthenticated) {
      apiFetch<any[]>('api/v1/auth/workspaces')
        .then((res) => {
          if (res.data) setWorkspaces(res.data);
        })
        .finally(() => setIsFetchingWorkspaces(false));
    }
  }, [isLoading, isAuthenticated, router]);

  const handleLogout = async () => {
    await logout();
    router.push('/login');
  };

  if (isLoading || !user) {
    return (
      <main style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <p style={{ color: 'var(--text-secondary)' }}>Loading authenticated workspace...</p>
      </main>
    );
  }

  return (
    <main style={{ minHeight: '100vh', padding: '2rem', display: 'flex', flexDirection: 'column', gap: '2rem', maxWidth: '1000px', margin: '0 auto' }}>
      {/* Top Bar */}
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border-subtle)', paddingBottom: '1.25rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div style={{
            width: '44px',
            height: '44px',
            borderRadius: '10px',
            background: 'linear-gradient(135deg, rgba(217, 119, 6, 0.2) 0%, rgba(13, 148, 136, 0.2) 100%)',
            border: '1px solid rgba(245, 158, 11, 0.3)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}>
            <Shield size={22} color="#F59E0B" />
          </div>
          <div>
            <h1 style={{ fontSize: '1.4rem', fontWeight: 800 }}>
              School<span className="gold-gradient-text">OS</span> Portal
            </h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
              Greenfield Rebuild &bull; Verified Environment
            </p>
          </div>
        </div>

        <button id="logout-btn" onClick={handleLogout} className="btn-secondary">
          <LogOut size={16} />
          <span>Sign Out</span>
        </button>
      </header>

      {/* Identity Card */}
      <section className="glass-panel" style={{ padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <div style={{
              width: '54px',
              height: '54px',
              borderRadius: '50%',
              background: 'linear-gradient(135deg, #0F2744 0%, #1B3A60 100%)',
              border: '2px solid var(--border-focus)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#FDE68A',
              fontWeight: 700,
              fontSize: '1.25rem'
            }}>
              {user.firstName[0]}{user.lastName[0]}
            </div>
            <div>
              <h2 style={{ fontSize: '1.35rem', fontWeight: 700 }}>
                {user.firstName} {user.lastName}
              </h2>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>{user.email}</p>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
            <span style={{
              background: user.platformRole === 'SUPER_ADMIN' ? 'rgba(245, 158, 11, 0.15)' : 'rgba(20, 184, 166, 0.15)',
              border: user.platformRole === 'SUPER_ADMIN' ? '1px solid var(--gold-primary)' : '1px solid var(--teal-primary)',
              color: user.platformRole === 'SUPER_ADMIN' ? '#FDE68A' : '#5EEAD4',
              padding: '0.35rem 0.85rem',
              borderRadius: '9999px',
              fontSize: '0.8rem',
              fontWeight: 700,
              letterSpacing: '0.05em'
            }}>
              {user.platformRole === 'SUPER_ADMIN' ? 'BUSINESS LOGIN: SUPER_ADMIN' : `ROLE: ${user.portalType}`}
            </span>

            <span style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.35rem',
              color: '#10B981',
              fontSize: '0.85rem',
              fontWeight: 600
            }}>
              <CheckCircle2 size={16} /> Active Session
            </span>
          </div>
        </div>

        {/* Tenant / School association info */}
        {user.tenantName && (
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: '1rem',
            paddingTop: '1rem',
            borderTop: '1px solid var(--border-subtle)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <Building2 size={20} color="var(--gold-glow)" />
              <div>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Organization</p>
                <p style={{ fontSize: '0.95rem', fontWeight: 600 }}>{user.tenantName}</p>
              </div>
            </div>

            {user.schoolName && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <School size={20} color="var(--teal-accent)" />
                <div>
                  <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Assigned Campus</p>
                  <p style={{ fontSize: '0.95rem', fontWeight: 600 }}>{user.schoolName}</p>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Authorized Workspaces Section */}
      <section style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <Layers size={20} color="var(--gold-glow)" />
          <h3 style={{ fontSize: '1.2rem', fontWeight: 700 }}>Authorized Workspaces</h3>
        </div>

        {isFetchingWorkspaces ? (
          <p style={{ color: 'var(--text-secondary)' }}>Discovering workspaces...</p>
        ) : workspaces.length === 0 ? (
          <p style={{ color: 'var(--text-muted)' }}>No authorized workspaces found for this identity.</p>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '1.25rem' }}>
            {workspaces.map((ws, i) => (
              <div key={i} className="glass-panel" style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--teal-accent)' }}>
                    {ws.type}
                  </span>
                  {ws.role && (
                    <span style={{ fontSize: '0.7rem', background: 'rgba(255,255,255,0.08)', padding: '2px 6px', borderRadius: '4px' }}>
                      {ws.role}
                    </span>
                  )}
                </div>

                <h4 style={{ fontSize: '1.05rem', fontWeight: 700 }}>
                  {ws.name || ws.tenantName}
                </h4>

                {ws.schools && ws.schools.length > 0 && (
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                    <span style={{ fontWeight: 600 }}>Campuses:</span>
                    {ws.schools.map((s: any, si: number) => (
                      <span key={si} style={{ paddingLeft: '0.5rem' }}>&bull; {s.name} ({s.code})</span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
