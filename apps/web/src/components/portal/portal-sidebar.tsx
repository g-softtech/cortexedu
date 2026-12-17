'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { usePortal } from '@/context/portal-context';
import {
  LayoutDashboard,
  CalendarCheck2,
  FileSpreadsheet,
  CreditCard,
  UserCheck,
  BookOpen,
  GraduationCap,
  Users,
  Shield,
  Lock,
  ChevronRight,
  ExternalLink,
  Laptop,
  FileText,
  Clock,
  ShoppingBag,
} from 'lucide-react';

interface NavItem {
  label: string;
  href: string;
  icon: any;
  id: string;
  isPermitted?: boolean;
  policyNotice?: string;
}

interface PortalSidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
}

export function PortalSidebar({ isOpen, onClose }: PortalSidebarProps) {
  const pathname = usePathname();
  const { activeRole, activeContext, selectedWard } = usePortal();

  const portalConfig = activeContext?.portalConfig;

  // Guardian Navigation Items
  const guardianNavItems: NavItem[] = [
    {
      label: 'Overview',
      href: '/portal/guardian',
      icon: LayoutDashboard,
      id: 'nav-guardian-overview',
    },
    {
      label: 'Ward Profile',
      href: '/portal/guardian/profile',
      icon: UserCheck,
      id: 'nav-guardian-profile',
    },
    {
      label: 'Attendance',
      href: '/portal/guardian/attendance',
      icon: CalendarCheck2,
      id: 'nav-guardian-attendance',
    },
    {
      label: 'Academic Results',
      href: '/portal/guardian/results',
      icon: FileSpreadsheet,
      id: 'nav-guardian-results',
    },
    {
      label: 'Fees & Finance',
      href: '/portal/guardian/finance',
      icon: CreditCard,
      id: 'nav-guardian-finance',
    },
    {
      label: 'Class Timetable',
      href: '/portal/guardian/timetable',
      icon: Clock,
      id: 'nav-guardian-timetable',
    },
    {
      label: 'Marketplace',
      href: '/portal/guardian/marketplace',
      icon: ShoppingBag,
      id: 'nav-guardian-marketplace',
    },
    {
      label: 'Homework & Tasks',
      href: '/portal/guardian/homework',
      icon: BookOpen,
      id: 'nav-guardian-homework',
    },
  ];

  // Student Navigation Items
  const studentNavItems: NavItem[] = [
    {
      label: 'Overview',
      href: '/portal/student',
      icon: LayoutDashboard,
      id: 'nav-student-overview',
      isPermitted: true,
    },
    {
      label: 'My Profile',
      href: '/portal/student/profile',
      icon: UserCheck,
      id: 'nav-student-profile',
      isPermitted: true,
    },
    {
      label: 'My Homework',
      href: '/portal/student/homework',
      icon: BookOpen,
      id: 'nav-student-homework',
      isPermitted: true,
    },
    {
      label: 'My Timetable',
      href: '/portal/student/timetable',
      icon: Clock,
      id: 'nav-student-timetable',
      isPermitted: true,
    },
    {
      label: 'My Attendance',
      href: '/portal/student/attendance',
      icon: CalendarCheck2,
      id: 'nav-student-attendance',
      isPermitted: portalConfig?.allowStudentAttendanceView ?? true,
      policyNotice: 'Disabled by school policy',
    },
    {
      label: 'My Results',
      href: '/portal/student/results',
      icon: FileSpreadsheet,
      id: 'nav-student-results',
      isPermitted: portalConfig?.allowStudentReportCardView ?? true,
      policyNotice: 'Disabled by school policy',
    },
    {
      label: 'My Fees & Invoices',
      href: '/portal/student/finance',
      icon: CreditCard,
      id: 'nav-student-finance',
      isPermitted: portalConfig?.allowStudentFinancials ?? false,
      policyNotice: 'Guardian-only access',
    },
    {
      label: 'Learning & CBT',
      href: '/portal/student/learning',
      icon: Laptop,
      id: 'nav-student-learning',
      isPermitted: true,
    },
  ];

  // Teacher Navigation Items
  const teacherNavItems: NavItem[] = [
    {
      label: 'Dashboard',
      href: '/portal/teacher',
      icon: LayoutDashboard,
      id: 'nav-teacher-dashboard',
      isPermitted: true,
    },
    {
      label: 'Teaching Schedule',
      href: '/portal/teacher/timetable',
      icon: Clock,
      id: 'nav-teacher-timetable',
      isPermitted: true,
    },
    {
      label: 'Classes & Cohorts',
      href: '/portal/teacher/classes',
      icon: Users,
      id: 'nav-teacher-classes',
      isPermitted: true,
    },
    {
      label: 'Daily Attendance',
      href: '/portal/teacher/attendance',
      icon: CalendarCheck2,
      id: 'nav-teacher-attendance',
      isPermitted: true,
    },
    {
      label: 'Gradebook',
      href: '/portal/teacher/gradebook',
      icon: FileSpreadsheet,
      id: 'nav-teacher-gradebook',
      isPermitted: true,
    },
    {
      label: 'Report Remarks',
      href: '/portal/teacher/remarks',
      icon: FileText,
      id: 'nav-teacher-remarks',
      isPermitted: true,
    },
    {
      label: 'CBT & Assessments',
      href: '/portal/teacher/cbt',
      icon: Laptop,
      id: 'nav-teacher-cbt',
      isPermitted: true,
    },
    {
      label: 'Homework Studio',
      href: '/portal/teacher/homework',
      icon: BookOpen,
      id: 'nav-teacher-homework',
      isPermitted: true,
    },
  ];

  const currentNavItems =
    activeRole === 'GUARDIAN'
      ? guardianNavItems
      : activeRole === 'STUDENT'
      ? studentNavItems
      : teacherNavItems;

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && <div className="sidebar-mobile-backdrop" onClick={onClose} />}

      <aside className={`portal-sidebar ${isOpen ? 'open' : ''}`}>
        <div className="sidebar-role-indicator">
          <div className="role-badge-container">
            {activeRole === 'GUARDIAN' ? (
              <>
                <Users size={16} className="text-gold" />
                <span className="role-title">Guardian Experience</span>
              </>
            ) : activeRole === 'STUDENT' ? (
              <>
                <GraduationCap size={16} className="text-teal" />
                <span className="role-title">Student Experience</span>
              </>
            ) : (
              <>
                <BookOpen size={16} className="text-gold" />
                <span className="role-title">Teacher Experience</span>
              </>
            )}
          </div>
          {activeRole === 'GUARDIAN' && selectedWard && (
            <div className="active-ward-pill">
              <span className="active-ward-label">Active Child:</span>
              <span className="active-ward-name">{selectedWard.firstName}</span>
            </div>
          )}
          {activeRole === 'TEACHER' && activeContext?.teacherData && (
            <div className="active-ward-pill">
              <span className="active-ward-label">Staff ID:</span>
              <span className="active-ward-name">{activeContext.teacherData.staffNumber}</span>
            </div>
          )}
        </div>

        <nav className="sidebar-nav">
          <ul className="nav-list">
            {currentNavItems.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href;
              const isPermitted = 'isPermitted' in item ? item.isPermitted : true;
              const policyNotice = 'policyNotice' in item ? item.policyNotice : null;

              return (
                <li key={item.href} className="nav-item">
                  <Link
                    href={item.href}
                    id={item.id}
                    onClick={onClose}
                    className={`nav-link ${isActive ? 'active' : ''} ${!isPermitted ? 'restricted' : ''}`}
                    title={!isPermitted && policyNotice ? policyNotice : item.label}
                  >
                    <div className="nav-link-content">
                      <Icon size={18} className="nav-icon" />
                      <span className="nav-label">{item.label}</span>
                    </div>

                    {!isPermitted ? (
                      <span className="restricted-badge" title={policyNotice || 'Restricted'}>
                        <Lock size={12} />
                      </span>
                    ) : isActive ? (
                      <ChevronRight size={14} className="active-indicator" />
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="sidebar-footer">
          <div className="security-notice">
            <Shield size={14} className="text-gold" />
            <span className="security-text">256-bit Encrypted Portal Session</span>
          </div>
          <Link href="/dashboard" className="back-to-admin-link">
            <span>Workspace Switcher</span>
            <ExternalLink size={12} />
          </Link>
        </div>
      </aside>
    </>
  );
}
