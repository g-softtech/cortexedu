'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { usePortal, WardSummary } from '@/context/portal-context';
import { useAuth } from '@/context/auth-context';
import {
  Shield,
  GraduationCap,
  Users,
  ChevronDown,
  LogOut,
  Calendar,
  Building,
  CheckCircle2,
  Sparkles,
  UserCheck,
  BookOpen,
  ArrowRightLeft,
  AlertCircle,
  Menu,
  X,
} from 'lucide-react';

interface PortalHeaderProps {
  onToggleMobileMenu?: () => void;
  isMobileMenuOpen?: boolean;
}

export function PortalHeader({ onToggleMobileMenu, isMobileMenuOpen }: PortalHeaderProps) {
  const router = useRouter();
  const { logout } = useAuth();
  const {
    user,
    activeContext,
    activeRole,
    availableExperiences,
    selectedWard,
    setSelectedWardId,
    switchRole,
    isLoading,
  } = usePortal();

  const [isRoleDropdownOpen, setIsRoleDropdownOpen] = useState(false);
  const [isWardDropdownOpen, setIsWardDropdownOpen] = useState(false);
  const [isUserDropdownOpen, setIsUserDropdownOpen] = useState(false);

  const guardianWards = activeContext?.guardianData?.wards || [];
  const canSwitchToStudent = availableExperiences.some(
    (e) => e.role === 'STUDENT' && e.schoolId === activeContext?.activeSchool?.id
  );
  const canSwitchToGuardian = availableExperiences.some(
    (e) => e.role === 'GUARDIAN' && e.schoolId === activeContext?.activeSchool?.id
  );
  const hasMultipleExperiences = availableExperiences.length > 1;

  const handleRoleSwitch = async (targetRole: 'GUARDIAN' | 'STUDENT' | 'TEACHER') => {
    setIsRoleDropdownOpen(false);
    await switchRole(targetRole);
    if (targetRole === 'GUARDIAN') {
      router.push('/portal/guardian');
    } else if (targetRole === 'STUDENT') {
      router.push('/portal/student');
    } else if (targetRole === 'TEACHER') {
      router.push('/portal/teacher');
    }
  };

  const handleLogout = async () => {
    await logout();
    router.push('/login');
  };

  const brandHref =
    activeRole === 'GUARDIAN'
      ? '/portal/guardian'
      : activeRole === 'STUDENT'
        ? '/portal/student'
        : '/portal/teacher';

  const brandSubtitle =
    activeRole === 'GUARDIAN'
      ? 'Guardian Portal'
      : activeRole === 'STUDENT'
        ? 'Student Portal'
        : 'Teacher Portal';

  const roleSwitchLabel =
    activeRole === 'GUARDIAN'
      ? 'Guardian Mode'
      : activeRole === 'STUDENT'
        ? 'Student Mode'
        : 'Teacher Mode';

  return (
    <header className="portal-header">
      <div className="portal-header-left">
        {onToggleMobileMenu && (
          <button
            onClick={onToggleMobileMenu}
            className="mobile-menu-toggle-btn"
            aria-label="Toggle navigation menu"
          >
            {isMobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        )}

        <Link href={brandHref} className="portal-brand-link">
          <div className="portal-brand-badge">
            <Shield size={20} className="text-gold" />
          </div>
          <div className="portal-brand-text">
            <span className="brand-title">
              School<span className="gold-gradient-text">OS</span>
            </span>
            <span className="brand-subtitle">
              {brandSubtitle}
            </span>
          </div>
        </Link>

        {/* School & Campus Context Badge */}
        {activeContext?.activeSchool && (
          <div className="header-school-badge hide-mobile">
            <Building size={14} className="text-secondary" />
            <span className="school-name">{activeContext.activeSchool.name}</span>
            {activeContext.activeTerm && (
              <span className="term-badge">
                <Calendar size={12} />
                {activeContext.activeTerm.academicYear.name} • {activeContext.activeTerm.name}
              </span>
            )}
          </div>
        )}
      </div>

      <div className="portal-header-right">
        {/* Ward Switcher for Guardian Experience */}
        {activeRole === 'GUARDIAN' && guardianWards.length > 0 && (
          <div className="header-ward-selector-wrapper">
            <button
              id="ward-selector-btn"
              onClick={() => setIsWardDropdownOpen(!isWardDropdownOpen)}
              className="header-ward-selector-btn"
              title="Select active child"
            >
              <div className="ward-avatar-small">
                {selectedWard?.firstName ? selectedWard.firstName[0] : 'W'}
              </div>
              <div className="ward-info-preview">
                <span className="ward-name-label">
                  {selectedWard ? `${selectedWard.firstName} ${selectedWard.lastName}` : 'Select Ward'}
                </span>
                {selectedWard?.enrollment?.class && (
                  <span className="ward-class-label">
                    {selectedWard.enrollment.class.name}
                    {selectedWard.enrollment.classArm ? ` (${selectedWard.enrollment.classArm.name})` : ''}
                  </span>
                )}
              </div>
              <ChevronDown size={14} className={`dropdown-arrow ${isWardDropdownOpen ? 'rotate-180' : ''}`} />
            </button>

            {isWardDropdownOpen && (
              <div className="header-dropdown-menu ward-dropdown">
                <div className="dropdown-header">
                  <span>Linked Children ({guardianWards.length})</span>
                </div>
                <div className="dropdown-list">
                  {guardianWards.map((w: WardSummary) => {
                    const isSelected = w.wardId === selectedWard?.wardId;
                    return (
                      <button
                        key={w.wardId}
                        id={`select-ward-${w.wardId}`}
                        onClick={() => {
                          setSelectedWardId(w.wardId);
                          setIsWardDropdownOpen(false);
                        }}
                        className={`dropdown-item ${isSelected ? 'active' : ''}`}
                      >
                        <div className="ward-avatar-small">
                          {w.firstName[0]}
                        </div>
                        <div className="dropdown-item-content">
                          <span className="item-title">{w.firstName} {w.lastName}</span>
                          <span className="item-subtitle">
                            {w.enrollment?.class?.name || 'Class Unassigned'}
                            {w.studentNumber ? ` • ${w.studentNumber}` : ''}
                          </span>
                        </div>
                        {isSelected && <CheckCircle2 size={16} className="text-emerald" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Multi-Role Switcher (Guardian <-> Student <-> Teacher) */}
        {hasMultipleExperiences && (
          <div className="header-role-switcher-wrapper">
            <button
              id="role-switcher-btn"
              onClick={() => setIsRoleDropdownOpen(!isRoleDropdownOpen)}
              className="header-role-switcher-btn"
              title="Switch Experience"
            >
              <ArrowRightLeft size={14} className="text-gold" />
              <span className="role-switch-label">
                {roleSwitchLabel}
              </span>
              <ChevronDown size={14} className={`dropdown-arrow ${isRoleDropdownOpen ? 'rotate-180' : ''}`} />
            </button>

            {isRoleDropdownOpen && (
              <div className="header-dropdown-menu role-dropdown">
                <div className="dropdown-header">
                  <span>Authorized Roles</span>
                </div>
                <div className="dropdown-list">
                  {availableExperiences.map((exp, idx) => {
                    const isActive = exp.role === activeRole;
                    const isStudentDisabled = exp.role === 'STUDENT' && !exp.isAvailable;
                    return (
                      <button
                        key={`${exp.role}-${exp.schoolId}-${idx}`}
                        id={`switch-role-${exp.role.toLowerCase()}`}
                        disabled={isStudentDisabled}
                        onClick={() => handleRoleSwitch(exp.role as 'GUARDIAN' | 'STUDENT' | 'TEACHER')}
                        className={`dropdown-item ${isActive ? 'active' : ''} ${isStudentDisabled ? 'disabled' : ''}`}
                      >
                        <div className="role-icon-box">
                          {exp.role === 'GUARDIAN' ? (
                            <Users size={16} />
                          ) : exp.role === 'STUDENT' ? (
                            <GraduationCap size={16} />
                          ) : (
                            <BookOpen size={16} />
                          )}
                        </div>
                        <div className="dropdown-item-content">
                          <span className="item-title">
                            {exp.role === 'GUARDIAN'
                              ? 'Guardian Experience'
                              : exp.role === 'STUDENT'
                                ? 'Student Experience'
                                : 'Teacher Experience'}
                          </span>
                          <span className="item-subtitle">
                            {isStudentDisabled
                              ? 'Disabled by School Administration'
                              : exp.schoolName}
                          </span>
                        </div>
                        {isActive && <CheckCircle2 size={16} className="text-emerald" />}
                        {isStudentDisabled && <AlertCircle size={14} className="text-amber" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* User Account Menu */}
        <div className="header-user-menu-wrapper">
          <button
            id="user-profile-btn"
            onClick={() => setIsUserDropdownOpen(!isUserDropdownOpen)}
            className="header-user-btn"
          >
            <div className="user-avatar-circle">
              {user?.firstName ? user.firstName[0] : 'U'}
              {user?.lastName ? user.lastName[0] : ''}
            </div>
            <span className="user-display-name hide-mobile">
              {user?.firstName} {user?.lastName}
            </span>
            <ChevronDown size={14} className="hide-mobile" />
          </button>

          {isUserDropdownOpen && (
            <div className="header-dropdown-menu user-dropdown">
              <div className="dropdown-user-header">
                <p className="user-full-name">{user?.firstName} {user?.lastName}</p>
                <p className="user-email-text">{user?.email}</p>
                <div className="user-role-badge">
                  {activeRole === 'GUARDIAN'
                    ? 'Primary Guardian Account'
                    : activeRole === 'STUDENT'
                      ? 'Student Account'
                      : 'Teaching Staff Account'}
                </div>
              </div>
              <div className="dropdown-divider" />
              <Link
                href={activeRole === 'GUARDIAN' ? '/portal/guardian/profile' : '/portal/student/profile'}
                className="dropdown-item"
                onClick={() => setIsUserDropdownOpen(false)}
              >
                <UserCheck size={16} />
                <span>My Profile</span>
              </Link>
              <Link
                href="/dashboard"
                className="dropdown-item"
                onClick={() => setIsUserDropdownOpen(false)}
              >
                <Building size={16} />
                <span>Workspace Switcher</span>
              </Link>
              <div className="dropdown-divider" />
              <button
                id="portal-logout-btn"
                onClick={handleLogout}
                className="dropdown-item danger"
              >
                <LogOut size={16} />
                <span>Sign Out</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
