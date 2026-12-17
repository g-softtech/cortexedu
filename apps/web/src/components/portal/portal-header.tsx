'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { usePortal, WardSummary } from '@/context/portal-context';
import { filterExperiencesForSchool } from '@/lib/portal-school-switcher';
import { useAuth } from '@/context/auth-context';
import { useTheme } from '@/context/theme-context';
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
  Sun,
  Moon,
} from 'lucide-react';

interface PortalHeaderProps {
  onToggleMobileMenu?: () => void;
  isMobileMenuOpen?: boolean;
}

export function PortalHeader({ onToggleMobileMenu, isMobileMenuOpen }: PortalHeaderProps) {
  const router = useRouter();
  const { user: authUser, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const {
    user,
    activeContext,
    activeRole,
    availableExperiences,
    authorizedSchools,
    selectedWard,
    setSelectedWardId,
    switchRole,
    switchSchool,
    isLoading,
  } = usePortal();

  const canAccessAdminDashboard = Boolean(
    authUser?.platformRole === 'SUPER_ADMIN' ||
    authUser?.roles?.includes('TENANT_ADMIN') ||
    authUser?.roles?.includes('SCHOOL_ADMIN')
  );

  const [isSchoolDropdownOpen, setIsSchoolDropdownOpen] = useState(false);
  const [isRoleDropdownOpen, setIsRoleDropdownOpen] = useState(false);
  const [isWardDropdownOpen, setIsWardDropdownOpen] = useState(false);
  const [isUserDropdownOpen, setIsUserDropdownOpen] = useState(false);

  const guardianWards = activeContext?.guardianData?.wards || [];
  const activeSchoolId = activeContext?.activeSchool?.id;
  const schoolExperiences = React.useMemo(
    () => filterExperiencesForSchool(availableExperiences, activeSchoolId),
    [availableExperiences, activeSchoolId]
  );
  const canSwitchToStudent = schoolExperiences.some(
    (e) => e.role === 'STUDENT' && e.isAvailable
  );
  const canSwitchToGuardian = schoolExperiences.some(
    (e) => e.role === 'GUARDIAN' && e.isAvailable
  );
  const hasMultipleExperiences = schoolExperiences.length > 1;
  const hasMultipleSchools = authorizedSchools.length > 1;

  const userDisplayName = React.useMemo(() => {
    if (activeRole === 'GUARDIAN' && activeContext?.guardianData?.firstName) {
      return `${activeContext.guardianData.firstName} ${activeContext.guardianData.lastName || ''}`.trim();
    }
    if (activeRole === 'TEACHER' && activeContext?.teacherData?.firstName) {
      return `${activeContext.teacherData.firstName} ${activeContext.teacherData.lastName || ''}`.trim();
    }
    if (activeRole === 'STUDENT' && activeContext?.studentData?.firstName) {
      return `${activeContext.studentData.firstName} ${activeContext.studentData.lastName || ''}`.trim();
    }
    if (user?.firstName) {
      return `${user.firstName} ${user.lastName || ''}`.trim();
    }
    return 'User Account';
  }, [activeRole, activeContext, user]);

  const userInitials = React.useMemo(() => {
    const parts = userDisplayName.split(' ').filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    }
    if (parts.length === 1 && parts[0].length > 0) {
      return parts[0][0].toUpperCase();
    }
    return 'U';
  }, [userDisplayName]);

  const handleSchoolSwitch = async (targetSchoolId: string) => {
    setIsSchoolDropdownOpen(false);
    setIsRoleDropdownOpen(false);
    setIsWardDropdownOpen(false);
    if (targetSchoolId === activeContext?.activeSchool?.id) return;
    const resolvedRole = await switchSchool(targetSchoolId);
    if (resolvedRole === 'GUARDIAN') {
      router.push('/portal/guardian');
    } else if (resolvedRole === 'STUDENT') {
      router.push('/portal/student');
    } else if (resolvedRole === 'TEACHER') {
      router.push('/portal/teacher');
    }
  };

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

        {/* School & Campus Context Badge / Multi-School Switcher */}
        {activeContext?.activeSchool && (
          hasMultipleSchools ? (
            <div className="header-school-switcher-wrapper">
              <button
                id="school-switcher-btn"
                onClick={() => {
                  setIsSchoolDropdownOpen(!isSchoolDropdownOpen);
                  setIsRoleDropdownOpen(false);
                  setIsWardDropdownOpen(false);
                }}
                className="header-school-switcher-btn"
                title="Switch Authorized School"
              >
                <Building size={14} className="text-secondary" />
                <span className="school-name">{activeContext.activeSchool.name}</span>
                {activeContext.activeTerm && (
                  <span className="term-badge hide-mobile">
                    <Calendar size={12} />
                    {activeContext.activeTerm.academicYear.name} • {activeContext.activeTerm.name}
                  </span>
                )}
                <span className="school-switch-pill">Switch ({authorizedSchools.length})</span>
                <ChevronDown size={14} className={`dropdown-arrow ${isSchoolDropdownOpen ? 'rotate-180' : ''}`} />
              </button>

              {isSchoolDropdownOpen && (
                <div className="header-dropdown-menu school-dropdown">
                  <div className="dropdown-header">
                    <span>Authorized Schools ({authorizedSchools.length})</span>
                  </div>
                  <div className="dropdown-list">
                    {authorizedSchools.map((school) => {
                      const isActive = school.schoolId === activeContext.activeSchool.id;
                      return (
                        <button
                          key={school.schoolId}
                          id={`switch-school-${school.schoolId}`}
                          onClick={() => handleSchoolSwitch(school.schoolId)}
                          className={`dropdown-item ${isActive ? 'active' : ''}`}
                        >
                          <div className="role-icon-box">
                            <Building size={16} />
                          </div>
                          <div className="dropdown-item-content">
                            <span className="item-title">{school.schoolName}</span>
                            <span className="item-subtitle">{school.schoolCode}</span>
                          </div>
                          {isActive && <CheckCircle2 size={16} className="text-emerald" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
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
          )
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
                  {schoolExperiences.map((exp, idx) => {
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

        {/* Theme Toggle */}
        <button
          onClick={toggleTheme}
          className="header-theme-toggle-btn"
          title={theme === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
          id="portal-theme-toggle-btn"
          aria-label="Toggle portal theme"
        >
          {theme === 'dark' ? <Sun size={16} className="text-gold" /> : <Moon size={16} className="text-teal" />}
        </button>

        {/* User Account Menu */}
        <div className="header-user-menu-wrapper">
          <button
            id="user-profile-btn"
            onClick={() => setIsUserDropdownOpen(!isUserDropdownOpen)}
            className="header-user-btn"
          >
            <div className="user-avatar-circle">
              {userInitials}
            </div>
            <span className="user-display-name hide-mobile">
              {userDisplayName}
            </span>
            <ChevronDown size={14} className="hide-mobile" />
          </button>

          {isUserDropdownOpen && (
            <div className="header-dropdown-menu user-dropdown">
              <div className="dropdown-user-header">
                <p className="user-full-name">{userDisplayName}</p>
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
                href={
                  activeRole === 'GUARDIAN'
                    ? '/portal/guardian/profile'
                    : activeRole === 'TEACHER'
                    ? '/portal/teacher/profile'
                    : '/portal/student/profile'
                }
                className="dropdown-item"
                onClick={() => setIsUserDropdownOpen(false)}
              >
                <UserCheck size={16} />
                <span>My Profile</span>
              </Link>
              {canAccessAdminDashboard && (
                <Link
                  href="/dashboard"
                  className="dropdown-item"
                  onClick={() => setIsUserDropdownOpen(false)}
                >
                  <Building size={16} />
                  <span>Workspace Switcher</span>
                </Link>
              )}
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
