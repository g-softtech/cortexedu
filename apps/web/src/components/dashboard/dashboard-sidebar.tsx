'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/context/auth-context';
import {
  getDashboardSidebarModeSections,
  reconcileOpenCategories,
  type SidebarIconKey,
} from '@/lib/workspace-mode';
import {
  LayoutDashboard,
  Building2,
  FileCheck2,
  ShieldCheck,
  BookOpen,
  Calendar,
  Users,
  GraduationCap,
  CalendarCheck2,
  FileSpreadsheet,
  Settings,
  Award,
  CreditCard,
  FileText,
  Wallet,
  Receipt,
  FileMinus,
  RefreshCw,
  ShoppingBag,
  Globe,
  Inbox,
  FolderTree,
  Laptop,
  CheckCircle2,
  ChevronDown,
  X,
  Sparkles,
  Layers,
} from 'lucide-react';

const ICON_MAP: Record<SidebarIconKey, any> = {
  LayoutDashboard,
  Building2,
  FileCheck2,
  CreditCard,
  ShieldCheck,
  BookOpen,
  Calendar,
  Users,
  GraduationCap,
  CalendarCheck2,
  FileSpreadsheet,
  Settings,
  Award,
  FileText,
  Wallet,
  Receipt,
  FileMinus,
  RefreshCw,
  ShoppingBag,
  Globe,
  Inbox,
  FolderTree,
  Laptop,
  CheckCircle2,
  Sparkles,
  Layers,
};

interface DashboardSidebarProps {
  isCollapsed: boolean;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
}

export function DashboardSidebar({
  isCollapsed,
  isMobileOpen,
  onCloseMobile,
}: DashboardSidebarProps) {
  const pathname = usePathname();
  const { user, activeWorkspace, isReadOnlySupportMode } = useAuth();

  const sidebarMode = useMemo(
    () =>
      getDashboardSidebarModeSections(
        isReadOnlySupportMode && !pathname.startsWith('/dashboard/platform') && user
          ? { ...user, platformRole: 'USER' }
          : user,
        activeWorkspace
      ),
    [user, activeWorkspace, isReadOnlySupportMode, pathname]
  );
  const navigationSections = sidebarMode.sections;

  const [openCategories, setOpenCategories] = useState<Record<string, boolean>>({
    'Overview': true,
    'Academics': true,
    'People & Attendance': true,
    'Teaching & Grading': true,
    'Finance & Billing': true,
    'Admissions & Website': true,
    'School Operations': true,
    'Platform Workspace': true,
    'Billing & Governance': true,
  });

  useEffect(() => {
    setOpenCategories((prev) => reconcileOpenCategories(prev, navigationSections, pathname));
  }, [pathname, navigationSections]);

  const toggleCategory = (title: string) => {
    setOpenCategories((prev) => ({ ...prev, [title]: !prev[title] }));
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {isMobileOpen && (
        <div
          onClick={onCloseMobile}
          className="dash-mobile-backdrop"
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.65)',
            zIndex: 45,
          }}
        />
      )}

      {/* Persistent Sidebar */}
      <aside
        className={`dash-sidebar ${isCollapsed ? 'collapsed' : ''} ${isMobileOpen ? 'mobile-open' : ''}`}
      >
        {/* Mobile Header with Close (Mobile View Only — Strictly Hidden on Desktop) */}
        <div className="dash-sidebar-mobile-header">
          <span style={{ fontWeight: 700, fontSize: '0.9rem', color: '#FFFFFF' }}>
            Navigation Menu
          </span>
          <button
            onClick={onCloseMobile}
            className="dash-icon-btn"
            title="Close Navigation Menu"
            aria-label="Close Navigation Menu"
          >
            <X size={18} />
          </button>
        </div>

        {/* Fixed Sidebar Header (Desktop View Only — Strictly Hidden on Mobile) */}
        {!isCollapsed && (
          <div className="dash-sidebar-desktop-header">
            <span style={{ fontSize: '0.6875rem', fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              {sidebarMode.isPlatformMode ? 'Platform Governance' : 'Navigation Modules'}
            </span>
            <span
              style={{
                fontSize: '0.625rem',
                fontWeight: 600,
                color: sidebarMode.isPlatformMode ? '#D2AD36' : '#34D399',
                background: sidebarMode.isPlatformMode ? 'rgba(210, 173, 54, 0.15)' : 'rgba(3, 151, 113, 0.15)',
                padding: '0.125rem 0.375rem',
                borderRadius: '4px',
              }}
            >
              {sidebarMode.badgeLabel}
            </span>
          </div>
        )}

        {/* Independently Scrollable Navigation Tree */}
        <div className="dash-sidebar-nav">
          {navigationSections.map((section) => {
            const isOpen = openCategories[section.title] ?? true;

            return (
              <div key={section.title} className={`sidebar-category ${!isOpen ? 'category-collapsed' : ''}`}>
                {!isCollapsed && (
                  <div
                    onClick={() => toggleCategory(section.title)}
                    className="sidebar-category-header"
                    role="button"
                    tabIndex={0}
                    aria-expanded={isOpen}
                  >
                    <span>{section.title}</span>
                    <ChevronDown size={14} className="category-chevron" />
                  </div>
                )}
                <div className="category-items dash-nav-group">
                  {section.items.map((item) => {
                    const Icon = ICON_MAP[item.iconKey] || LayoutDashboard;
                    const isActive = pathname === item.href;

                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={onCloseMobile}
                        className={`dash-nav-link ${isActive ? 'active' : ''}`}
                        title={isCollapsed ? item.label : undefined}
                      >
                        <Icon size={18} style={{ flexShrink: 0 }} />
                        {!isCollapsed && (
                          <>
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {item.label}
                            </span>
                            {item.badge && (
                              <span
                                className={`dash-nav-badge ${
                                  item.badgeType === 'gold'
                                    ? 'gold'
                                    : item.badgeType === 'amber'
                                    ? 'amber'
                                    : ''
                                }`}
                              >
                                {item.badge}
                              </span>
                            )}
                          </>
                        )}
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        {/* Fixed Footer */}
        {!isCollapsed && (
          <div className="dash-sidebar-footer">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '0.5rem 0.75rem',
                borderRadius: '0.5rem',
                background: 'rgba(255, 255, 255, 0.03)',
                border: '1px solid rgba(255, 255, 255, 0.06)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', overflow: 'hidden' }}>
                <div
                  style={{
                    width: '6px',
                    height: '6px',
                    borderRadius: '50%',
                    backgroundColor: sidebarMode.isPlatformMode ? '#D2AD36' : '#34D399',
                    flexShrink: 0,
                  }}
                />
                <span style={{ fontSize: '0.7rem', color: '#94A3B8', fontWeight: 500, whiteSpace: 'nowrap' }}>
                  {sidebarMode.isPlatformMode ? 'Platform Root Active' : 'Staging Isolation Active'}
                </span>
              </div>
              <span style={{ fontSize: '0.65rem', fontFamily: 'monospace', color: '#64748B' }}>
                v2.0
              </span>
            </div>
          </div>
        )}
      </aside>
    </>
  );
}
