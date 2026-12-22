'use client';

import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/auth-context';
import { useTheme } from '@/context/theme-context';
import { useDashboard } from '@/context/dashboard-context';
import { getDashboardHeaderContext } from '@/lib/workspace-mode';
import {
  Menu,
  Bell,
  LogOut,
  Sun,
  Moon,
  Settings,
  Shield,
  CheckCircle2,
  CalendarCheck2,
  Inbox,
  X,
  ChevronRight,
} from 'lucide-react';

interface DashboardHeaderProps {
  isSidebarCollapsed: boolean;
  onToggleSidebar: () => void;
  isMobileMenuOpen: boolean;
  onToggleMobileMenu: () => void;
  selectedCampus: string;
  onSelectCampus: (campusCode: string) => void;
}

export function DashboardHeader({
  isMobileMenuOpen,
  onToggleMobileMenu,
  selectedCampus,
  onSelectCampus,
}: DashboardHeaderProps) {
  const { user, activeWorkspace, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { academicSession, campuses } = useDashboard();
  const router = useRouter();

  // Popover state
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [hasUnreadAlerts, setHasUnreadAlerts] = useState(true);

  const profileRef = useRef<HTMLDivElement>(null);
  const notificationsRef = useRef<HTMLDivElement>(null);

  // Close popovers on click outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (profileRef.current && !profileRef.current.contains(event.target as Node)) {
        setIsProfileOpen(false);
      }
      if (notificationsRef.current && !notificationsRef.current.contains(event.target as Node)) {
        setIsNotificationsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleLogout = async () => {
    await logout();
    router.push('/login');
  };

  const headerCtx = getDashboardHeaderContext(user, activeWorkspace);
  const institutionName = headerCtx.institutionLabel;
  const adminName = headerCtx.adminName;
  const adminRole = headerCtx.adminRole;
  const adminEmail = headerCtx.adminEmail;
  const initials = headerCtx.initials;

  // Check if current user is restricted to a specific campus
  const isCampusRestricted =
    activeWorkspace?.accessLevel === 'CAMPUS_SPECIFIC' ||
    user?.accessLevel === 'CAMPUS_SPECIFIC' ||
    user?.portalType === 'CAMPUS_ADMIN' ||
    user?.portalType === 'TEACHER';

  const userCampusCode = activeWorkspace?.campusCode || user?.campusCode || null;

  useEffect(() => {
    if (isCampusRestricted && userCampusCode && selectedCampus !== userCampusCode) {
      onSelectCampus(userCampusCode);
    }
  }, [isCampusRestricted, userCampusCode, selectedCampus, onSelectCampus]);

  return (
    <header className="dash-header">
      {/* Left Cluster: Mobile Menu Toggle, Brand, Campus Context */}
      <div className="dash-header-left">
        {/* Mobile Menu Toggle (Mobile View Only) */}
        <button
          onClick={onToggleMobileMenu}
          className="dash-icon-btn dash-mobile-menu-btn"
          title="Open Navigation Menu"
          aria-label="Open Navigation Menu"
        >
          <Menu size={20} />
        </button>

        {/* Brand & Institution Hierarchy */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem' }}>
          <Link href={headerCtx.brandHref} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', textDecoration: 'none' }}>
            <span style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--dash-text)', letterSpacing: '-0.02em' }}>
              Cortex<span style={{ color: '#D2AD36' }}>Edu</span>
            </span>
          </Link>
          <span style={{ color: 'var(--dash-text-subtle)', fontSize: '0.85rem' }}>/</span>
          <span style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--dash-text)' }}>
            {institutionName}
          </span>
          {headerCtx.isPlatformMode && (
            <span
              style={{
                fontSize: '0.625rem',
                fontWeight: 700,
                padding: '0.125rem 0.45rem',
                borderRadius: '9999px',
                background: 'rgba(210, 173, 54, 0.16)',
                border: '1px solid rgba(210, 173, 54, 0.4)',
                color: '#D2AD36',
                letterSpacing: '0.04em',
              }}
            >
              PLATFORM
            </span>
          )}
        </div>

        {/* Single Authoritative Campus Selector (School mode only) */}
        {headerCtx.showSchoolSelectors && (
          <div style={{ marginLeft: '0.5rem' }}>
            <select
              value={selectedCampus}
              onChange={(e) => onSelectCampus(e.target.value)}
              className="dash-campus-select"
              aria-label="Filter Institutional Campus"
              disabled={isCampusRestricted}
              title={isCampusRestricted ? `Campus restricted to ${userCampusCode || selectedCampus}` : 'Filter Institutional Campus'}
            >
              {!isCampusRestricted && (
                <option value="ALL">All Campuses (School-Wide)</option>
              )}
              {campuses.map((c) => (
                (!isCampusRestricted || userCampusCode === c.code) && (
                  <option key={c.id} value={c.code}>
                    {c.name} ({c.code})
                  </option>
                )
              ))}
            </select>
          </div>
        )}

        {/* Academic Session Indicator (School mode only) */}
        {headerCtx.showSchoolSelectors && (
          <div className="dash-session-indicator">
            <span id="header-academic-session-badge" className="dash-session-badge">
              {academicSession.displayText}
            </span>
          </div>
        )}
      </div>

      {/* Right Cluster: Theme Switcher, Notifications, Profile, Sign-Out */}
      <div className="dash-header-right">
        {/* Theme Toggle Button (Light/Dark Mode) */}
        <button
          onClick={toggleTheme}
          className="dash-icon-btn"
          title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          aria-label="Toggle Theme Mode"
        >
          {theme === 'dark' ? <Sun size={18} color="#D2AD36" /> : <Moon size={18} color="#3B82F6" />}
        </button>

        {/* Notifications Bell Dropdown (School operational alerts only) */}
        {headerCtx.showSchoolAlerts && (
        <div ref={notificationsRef} style={{ position: 'relative' }}>
          <button
            onClick={() => {
              setIsNotificationsOpen((prev) => !prev);
              setIsProfileOpen(false);
            }}
            className={`dash-icon-btn ${isNotificationsOpen ? 'active' : ''}`}
            title="Institutional Alerts"
            aria-label="Institutional Alerts"
            style={{ position: 'relative' }}
          >
            <Bell size={18} />
            {hasUnreadAlerts && (
              <span
                style={{
                  position: 'absolute',
                  top: '6px',
                  right: '6px',
                  width: '7px',
                  height: '7px',
                  borderRadius: '50%',
                  backgroundColor: '#D2AD36',
                }}
              />
            )}
          </button>

          {/* Notifications Popover Panel */}
          {isNotificationsOpen && (
            <div className="dash-popover" style={{ right: 0, width: '340px' }}>
              <div className="dash-popover-header">
                <div>
                  <div style={{ fontSize: '0.8125rem', fontWeight: 700, color: 'var(--dash-text)' }}>
                    System Alerts &amp; Notifications
                  </div>
                  <div style={{ fontSize: '0.6875rem', color: 'var(--dash-text-subtle)' }}>
                    Real-time operational alerts
                  </div>
                </div>
                <button
                  onClick={() => setIsNotificationsOpen(false)}
                  className="dash-icon-btn"
                  style={{ padding: '0.25rem' }}
                >
                  <X size={15} />
                </button>
              </div>

              <div style={{ maxHeight: '320px', overflowY: 'auto' }}>
                {/* Alert 1 */}
                <div style={{ padding: '0.75rem 1rem', borderBottom: '1px solid var(--dash-border)', display: 'flex', gap: '0.75rem' }}>
                  <div style={{ width: '28px', height: '28px', borderRadius: '50%', background: 'rgba(210, 173, 54, 0.15)', color: '#D2AD36', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: '0.1rem' }}>
                    <Inbox size={14} />
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--dash-text)' }}>
                      8 New Admissions Enquiries
                    </div>
                    <div style={{ fontSize: '0.6875rem', color: 'var(--dash-text-muted)', marginTop: '0.15rem' }}>
                      Prospective guardian leads awaiting administrative triage.
                    </div>
                    <div style={{ fontSize: '0.625rem', color: 'var(--dash-text-subtle)', marginTop: '0.25rem', fontFamily: 'monospace' }}>
                      Today • 11:58
                    </div>
                  </div>
                </div>

                {/* Alert 2 */}
                <div style={{ padding: '0.75rem 1rem', borderBottom: '1px solid var(--dash-border)', display: 'flex', gap: '0.75rem' }}>
                  <div style={{ width: '28px', height: '28px', borderRadius: '50%', background: 'rgba(245, 158, 11, 0.15)', color: '#FCD34D', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: '0.1rem' }}>
                    <CalendarCheck2 size={14} />
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--dash-text)' }}>
                      Today's Roll Call Open
                    </div>
                    <div style={{ fontSize: '0.6875rem', color: 'var(--dash-text-muted)', marginTop: '0.15rem' }}>
                      32 class arm registers ready for morning attendance roll.
                    </div>
                    <div style={{ fontSize: '0.625rem', color: 'var(--dash-text-subtle)', marginTop: '0.25rem', fontFamily: 'monospace' }}>
                      Today • 08:00
                    </div>
                  </div>
                </div>

                {/* Alert 3 */}
                <div style={{ padding: '0.75rem 1rem', display: 'flex', gap: '0.75rem' }}>
                  <div style={{ width: '28px', height: '28px', borderRadius: '50%', background: 'rgba(3, 151, 113, 0.15)', color: '#34D399', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginTop: '0.1rem' }}>
                    <Shield size={14} />
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--dash-text)' }}>
                      Argon2id Credential Secured
                    </div>
                    <div style={{ fontSize: '0.6875rem', color: 'var(--dash-text-muted)', marginTop: '0.15rem' }}>
                      Administrator staging credentials verified in local store.
                    </div>
                    <div style={{ fontSize: '0.625rem', color: 'var(--dash-text-subtle)', marginTop: '0.25rem', fontFamily: 'monospace' }}>
                      Today • 14:48
                    </div>
                  </div>
                </div>
              </div>

              <div style={{ padding: '0.625rem 1rem', borderTop: '1px solid var(--dash-border)', background: 'var(--dash-surface)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <button
                  onClick={() => setHasUnreadAlerts(false)}
                  style={{
                    background: 'none',
                    border: 'none',
                    fontSize: '0.6875rem',
                    color: 'var(--dash-gold)',
                    fontWeight: 600,
                    cursor: 'pointer',
                    padding: 0,
                  }}
                >
                  Mark all as read
                </button>
                <Link
                  href="/dashboard/website/enquiries"
                  onClick={() => setIsNotificationsOpen(false)}
                  style={{ fontSize: '0.6875rem', color: 'var(--dash-text-subtle)', textDecoration: 'none' }}
                >
                  View Enquiries &rarr;
                </Link>
              </div>
            </div>
          )}
        </div>
        )}

        {/* Administrator Profile Menu & Popover */}
        <div ref={profileRef} style={{ position: 'relative' }}>
          <div
            onClick={() => {
              setIsProfileOpen((prev) => !prev);
              setIsNotificationsOpen(false);
            }}
            role="button"
            tabIndex={0}
            title="Administrator Account & Session"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.625rem',
              paddingLeft: '0.75rem',
              borderLeft: '1px solid var(--dash-border)',
              cursor: 'pointer',
              userSelect: 'none',
            }}
          >
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '50%',
                background: 'linear-gradient(135deg, #0F2744 0%, #1B3A60 100%)',
                border: '1px solid #D2AD36',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#D2AD36',
                fontWeight: 700,
                fontSize: '0.75rem',
                flexShrink: 0,
              }}
            >
              {initials}
            </div>

            <div className="dash-admin-details">
              <div style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--dash-text)', lineHeight: 1.2 }}>
                {adminName}
              </div>
              <div style={{ fontSize: '0.65rem', fontWeight: 600, color: 'var(--dash-text-subtle)' }}>
                {adminRole}
              </div>
            </div>
          </div>

          {/* Administrator Profile Popover Card */}
          {isProfileOpen && (
            <div className="dash-popover" style={{ right: 0, width: '280px' }}>
              <div style={{ padding: '1rem', borderBottom: '1px solid var(--dash-border)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <div
                    style={{
                      width: '40px',
                      height: '40px',
                      borderRadius: '50%',
                      background: 'linear-gradient(135deg, #0F2744 0%, #1B3A60 100%)',
                      border: '1px solid #D2AD36',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#D2AD36',
                      fontWeight: 700,
                      fontSize: '0.875rem',
                      flexShrink: 0,
                    }}
                  >
                    {initials}
                  </div>
                  <div style={{ overflow: 'hidden' }}>
                    <div style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--dash-text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {adminName}
                    </div>
                    <div style={{ fontSize: '0.7rem', color: 'var(--dash-text-subtle)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {adminEmail}
                    </div>
                    <span
                      style={{
                        display: 'inline-block',
                        marginTop: '0.25rem',
                        fontSize: '0.625rem',
                        fontWeight: 700,
                        padding: '0.1rem 0.4rem',
                        borderRadius: '4px',
                        background: 'rgba(210, 173, 54, 0.15)',
                        color: '#D2AD36',
                      }}
                    >
                      {adminRole}
                    </span>
                  </div>
                </div>

                <div style={{ marginTop: '0.75rem', paddingTop: '0.5rem', borderTop: '1px solid var(--dash-border)', fontSize: '0.7rem', color: 'var(--dash-text-muted)' }}>
                  {headerCtx.isPlatformMode ? (
                    <div>Workspace: <strong style={{ color: 'var(--dash-text)' }}>CortexEdu Platform Administration</strong></div>
                  ) : (
                    <>
                      <div>Institution: <strong style={{ color: 'var(--dash-text)' }}>{institutionName}</strong></div>
                      <div style={{ marginTop: '0.2rem' }}>
                        Campuses: <strong style={{ color: 'var(--dash-text)' }}>
                          {campuses.length > 0 ? campuses.map((c) => c.name || c.code).join(' & ') : 'None configured'}
                        </strong>
                      </div>
                    </>
                  )}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', marginTop: '0.35rem', color: '#34D399' }}>
                    <CheckCircle2 size={12} />
                    <span>Active Verified Session</span>
                  </div>
                </div>
              </div>

              {/* Menu Actions */}
              <div style={{ padding: '0.35rem 0' }}>
                <Link
                  href={headerCtx.settingsHref}
                  onClick={() => setIsProfileOpen(false)}
                  className="dash-popover-item"
                >
                  <Settings size={15} color="var(--dash-text-muted)" />
                  <span>{headerCtx.settingsLabel}</span>
                  <ChevronRight size={14} style={{ marginLeft: 'auto', color: 'var(--dash-text-subtle)' }} />
                </Link>

                <button
                  onClick={() => {
                    toggleTheme();
                    setIsProfileOpen(false);
                  }}
                  className="dash-popover-item"
                >
                  {theme === 'dark' ? <Sun size={15} color="#D2AD36" /> : <Moon size={15} color="#3B82F6" />}
                  <span>{theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
                </button>
              </div>

              <div className="dash-popover-divider" />

              <div style={{ padding: '0.35rem 0' }}>
                <button
                  onClick={handleLogout}
                  className="dash-popover-item"
                  style={{ color: '#EF4444' }}
                >
                  <LogOut size={15} color="#EF4444" />
                  <span>Sign Out of Session</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
