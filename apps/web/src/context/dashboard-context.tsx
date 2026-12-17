'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/context/auth-context';
import { apiFetch } from '@/lib/api-client';
import { resolveExplicitSchoolId } from '@/lib/workspace-mode';

export interface CampusItem {
  id: string;
  name: string;
  code: string;
  status?: string;
}

export interface AcademicSessionContext {
  sessionName: string;
  termName: string;
  sessionId?: string;
  termId?: string;
  hasActiveSession: boolean;
  hasActiveTerm: boolean;
  displayText: string;
}

interface DashboardContextType {
  selectedCampus: string;
  setSelectedCampus: (campus: string) => void;
  isSidebarCollapsed: boolean;
  toggleSidebar: () => void;
  isMobileMenuOpen: boolean;
  toggleMobileMenu: () => void;
  closeMobileMenu: () => void;
  academicSession: AcademicSessionContext;
  refreshAcademicSession: () => Promise<void>;
  campuses: CampusItem[];
  refreshCampuses: () => Promise<void>;
}

const DashboardContext = createContext<DashboardContextType | undefined>(undefined);

const UNCONFIGURED_ACADEMIC_SESSION: AcademicSessionContext = {
  sessionName: '',
  termName: '',
  hasActiveSession: false,
  hasActiveTerm: false,
  displayText: 'No Session Configured',
};

export function DashboardProvider({ children }: { children: React.ReactNode }) {
  const { user, activeWorkspace, workspaces } = useAuth();
  const [selectedCampus, setSelectedCampus] = useState<string>('ALL');
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState<boolean>(false);

  const [academicSession, setAcademicSession] = useState<AcademicSessionContext>(
    UNCONFIGURED_ACADEMIC_SESSION
  );

  const [campuses, setCampuses] = useState<CampusItem[]>([]);

  const toggleSidebar = () => setIsSidebarCollapsed((prev) => !prev);
  const toggleMobileMenu = () => setIsMobileMenuOpen((prev) => !prev);
  const closeMobileMenu = () => setIsMobileMenuOpen(false);

  // Synchronize initial campus if user is restricted to a specific campus
  useEffect(() => {
    const assignedCode = activeWorkspace?.campusCode || user?.campusCode;
    if (assignedCode && (user?.accessLevel === 'CAMPUS_SPECIFIC' || activeWorkspace?.accessLevel === 'CAMPUS_SPECIFIC' || user?.portalType === 'CAMPUS_ADMIN' || user?.portalType === 'TEACHER')) {
      setSelectedCampus(assignedCode);
    }
  }, [user?.campusCode, user?.accessLevel, user?.portalType, activeWorkspace?.campusCode, activeWorkspace?.accessLevel]);

  const refreshCampuses = useCallback(async () => {
    const schoolId = resolveExplicitSchoolId(user, activeWorkspace, workspaces);

    if (!schoolId) {
      setCampuses([]);
      return;
    }

    try {
      const res = await apiFetch<CampusItem[]>(`api/v1/academics/campuses?schoolId=${schoolId}`);
      if (res.data && Array.isArray(res.data)) {
        setCampuses(res.data);
      } else {
        setCampuses([]);
      }
    } catch {
      setCampuses([]);
    }
  }, [user, activeWorkspace, workspaces]);

  useEffect(() => {
    refreshCampuses();
  }, [refreshCampuses]);

  const refreshAcademicSession = useCallback(async () => {
    const schoolId = resolveExplicitSchoolId(user, activeWorkspace, workspaces);

    if (!schoolId) {
      setAcademicSession(UNCONFIGURED_ACADEMIC_SESSION);
      return;
    }

    setAcademicSession(UNCONFIGURED_ACADEMIC_SESSION);

    try {
      const res = await apiFetch<any[]>(`api/v1/academics/years?schoolId=${schoolId}`);
      const yrs = res.data || [];
      if (yrs.length > 0) {
        // Priority 1: Year owning the currently active term
        // Priority 2: Year marked as isCurrent
        // Priority 3: First year in array (latest by date)
        const activeYear =
          yrs.find((y: any) => y.terms?.some((t: any) => t.isCurrent)) ||
          yrs.find((y: any) => y.isCurrent) ||
          yrs[0];

        const currentTerm = activeYear?.terms?.find((t: any) => t.isCurrent);
        const sessionName = activeYear?.name || '';
        const termName = currentTerm?.name || '';
        const displayText = sessionName
          ? termName
            ? `${sessionName} • ${termName}`
            : `${sessionName} • No Active Term`
          : 'No Session Configured';

        setAcademicSession({
          sessionName,
          termName,
          sessionId: activeYear?.id,
          termId: currentTerm?.id,
          hasActiveSession: !!activeYear?.isCurrent,
          hasActiveTerm: !!currentTerm?.isCurrent,
          displayText,
        });
      } else {
        setAcademicSession(UNCONFIGURED_ACADEMIC_SESSION);
      }
    } catch {
      setAcademicSession(UNCONFIGURED_ACADEMIC_SESSION);
    }
  }, [user, activeWorkspace, workspaces]);

  useEffect(() => {
    refreshAcademicSession();
  }, [refreshAcademicSession]);

  useEffect(() => {
    const handleUpdate = () => {
      refreshAcademicSession();
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('schoolos:academic-context-updated', handleUpdate);
      return () => {
        window.removeEventListener('schoolos:academic-context-updated', handleUpdate);
      };
    }
  }, [refreshAcademicSession]);

  return (
    <DashboardContext.Provider
      value={{
        selectedCampus,
        setSelectedCampus,
        isSidebarCollapsed,
        toggleSidebar,
        isMobileMenuOpen,
        toggleMobileMenu,
        closeMobileMenu,
        academicSession,
        refreshAcademicSession,
        campuses,
        refreshCampuses,
      }}
    >
      {children}
    </DashboardContext.Provider>
  );
}

export function useDashboard() {
  const context = useContext(DashboardContext);
  if (!context) {
    throw new Error('useDashboard must be used within a DashboardProvider');
  }
  return context;
}
