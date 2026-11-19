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
  Laptop,
  Users,
} from 'lucide-react';

export function PortalBottomNav() {
  const pathname = usePathname();
  const { activeRole, activeContext } = usePortal();
  const portalConfig = activeContext?.portalConfig;

  const guardianItems = [
    { label: 'Overview', href: '/portal/guardian', icon: LayoutDashboard },
    { label: 'Wards', href: '/portal/guardian/profile', icon: UserCheck },
    { label: 'Attendance', href: '/portal/guardian/attendance', icon: CalendarCheck2 },
    { label: 'Results', href: '/portal/guardian/results', icon: FileSpreadsheet },
    { label: 'Finance', href: '/portal/guardian/finance', icon: CreditCard },
  ];

  const studentItems = [
    { label: 'Overview', href: '/portal/student', icon: LayoutDashboard },
    { label: 'Profile', href: '/portal/student/profile', icon: UserCheck },
    {
      label: 'Attendance',
      href: '/portal/student/attendance',
      icon: CalendarCheck2,
      hidden: !(portalConfig?.allowStudentAttendanceView ?? true),
    },
    {
      label: 'Results',
      href: '/portal/student/results',
      icon: FileSpreadsheet,
      hidden: !(portalConfig?.allowStudentReportCardView ?? true),
    },
    { label: 'Learning', href: '/portal/student/learning', icon: Laptop },
  ];

  const teacherItems = [
    { label: 'Overview', href: '/portal/teacher', icon: LayoutDashboard },
    { label: 'Classes', href: '/portal/teacher/classes', icon: Users },
    { label: 'Attendance', href: '/portal/teacher/attendance', icon: CalendarCheck2 },
    { label: 'Gradebook', href: '/portal/teacher/gradebook', icon: FileSpreadsheet },
    { label: 'CBT', href: '/portal/teacher/cbt', icon: Laptop },
  ];

  const items = (
    activeRole === 'GUARDIAN'
      ? guardianItems
      : activeRole === 'STUDENT'
      ? studentItems
      : teacherItems
  ).filter((i: any) => !i.hidden);

  return (
    <nav className="portal-bottom-nav" aria-label="Mobile Navigation">
      <div className="bottom-nav-container">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`bottom-nav-item ${isActive ? 'active' : ''}`}
            >
              <Icon size={20} className="bottom-nav-icon" />
              <span className="bottom-nav-label">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
