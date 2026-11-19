'use client';

import React, { useState } from 'react';
import { PortalProvider, usePortal } from '@/context/portal-context';
import { PortalHeader } from '@/components/portal/portal-header';
import { PortalSidebar } from '@/components/portal/portal-sidebar';
import { PortalBottomNav } from '@/components/portal/portal-bottom-nav';
import { Shield, Loader2, AlertCircle } from 'lucide-react';
import '@/styles/portal.css';

function PortalLayoutInner({ children }: { children: React.ReactNode }) {
  const { isLoading, error, refreshContext } = usePortal();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  if (isLoading) {
    return (
      <div className="portal-loading-screen">
        <div className="portal-loading-card glass-panel">
          <div className="portal-loading-brand">
            <Shield size={32} className="text-gold animate-pulse" />
            <h2 className="portal-loading-title">
              School<span className="gold-gradient-text">OS</span> Portal
            </h2>
          </div>
          <div className="portal-loading-spinner">
            <Loader2 size={24} className="animate-spin text-teal" />
            <span>Resolving Authoritative Session Context...</span>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="portal-error-screen">
        <div className="portal-error-card glass-panel">
          <AlertCircle size={36} className="text-danger" />
          <h2>Portal Authorization Error</h2>
          <p>{error}</p>
          <button onClick={() => refreshContext()} className="btn-primary" style={{ maxWidth: '200px' }}>
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="portal-layout-wrapper">
      <PortalHeader
        isMobileMenuOpen={isMobileMenuOpen}
        onToggleMobileMenu={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
      />

      <div className="portal-body-container">
        <PortalSidebar
          isOpen={isMobileMenuOpen}
          onClose={() => setIsMobileMenuOpen(false)}
        />

        <main className="portal-main-content" id="portal-main-area">
          {children}
        </main>
      </div>

      <PortalBottomNav />
    </div>
  );
}

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return (
    <PortalProvider>
      <PortalLayoutInner>{children}</PortalLayoutInner>
    </PortalProvider>
  );
}
