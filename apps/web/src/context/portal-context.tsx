'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { apiFetch } from '@/lib/api-client';
import { useAuth } from '@/context/auth-context';

export interface WardSummary {
  wardId: string;
  studentNumber: string;
  firstName: string;
  lastName: string;
  middleName?: string | null;
  gender: string;
  photoUrl?: string | null;
  status: string;
  campus?: {
    id: string;
    name: string;
    code: string;
  } | null;
  enrollment?: {
    class: { id: string; name: string; code: string };
    classArm: { id: string; name: string; code: string };
    academicYear: { id: string; name: string };
  } | null;
  relationship: string;
  isPrimary: boolean;
  isEmergencyContact: boolean;
  attendanceOverview?: {
    totalSessions: number;
    presentCount: number;
    absentCount: number;
    lateCount: number;
    attendancePercentage: number;
  };
  publishedResultsCount?: number;
  financialOverview?: {
    totalInvoiced: number;
    totalPaid: number;
    outstandingBalance: number;
    hasOverdue: boolean;
  };
}

export interface PortalSchoolConfig {
  isStudentPortalEnabled: boolean;
  allowStudentFinancials: boolean;
  allowStudentAttendanceView: boolean;
  allowStudentReportCardView: boolean;
}

export interface AvailableExperience {
  role: 'GUARDIAN' | 'STUDENT' | 'TEACHER' | 'STAFF';
  schoolId: string;
  schoolName: string;
  schoolCode: string;
  tenantId: string;
  identifier?: string;
  wardsCount?: number;
  isAvailable: boolean;
}

export interface ActiveContext {
  activeSchool: {
    id: string;
    name: string;
    code: string;
    tenantId: string;
  };
  portalConfig: PortalSchoolConfig;
  activeTerm: {
    id: string;
    name: string;
    code: string;
    startDate: string;
    endDate: string;
    academicYear: {
      id: string;
      name: string;
      code: string;
    };
  } | null;
  activeRole: 'GUARDIAN' | 'STUDENT' | 'TEACHER' | 'STAFF';
  guardianData: {
    wards: WardSummary[];
    isAvailable: boolean;
  } | null;
  studentData: {
    studentId: string;
    studentNumber: string;
    firstName: string;
    lastName: string;
    middleName?: string | null;
    campus?: { id: string; name: string; code: string } | null;
    enrollment?: any;
    isIdentityLinked: boolean;
    isStudentPortalAvailable: boolean;
  } | null;
  teacherData: {
    staffProfileId: string;
    staffNumber: string;
    firstName: string;
    lastName: string;
    email?: string | null;
    phone?: string | null;
    designation?: string | null;
    status: string;
    primaryCampus?: { id: string; name: string; code: string } | null;
    assignmentsCount: number;
    isAvailable: boolean;
  } | null;
}

interface PortalContextType {
  user: {
    id: string;
    email: string;
    firstName: string;
    lastName: string;
    isActive: boolean;
    isSuspended: boolean;
  } | null;
  availableExperiences: AvailableExperience[];
  activeContext: ActiveContext | null;
  activeRole: 'GUARDIAN' | 'STUDENT' | 'TEACHER';
  selectedWardId: string | null;
  selectedWard: WardSummary | null;
  setSelectedWardId: (wardId: string) => void;
  switchRole: (role: 'GUARDIAN' | 'STUDENT' | 'TEACHER') => Promise<void>;
  switchSchool: (schoolId: string) => Promise<void>;
  isLoading: boolean;
  error: string | null;
  refreshContext: () => Promise<void>;
}

const PortalContext = createContext<PortalContextType | undefined>(undefined);

export function PortalProvider({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const [user, setUser] = useState<PortalContextType['user']>(null);
  const [availableExperiences, setAvailableExperiences] = useState<AvailableExperience[]>([]);
  const [activeContext, setActiveContext] = useState<ActiveContext | null>(null);
  const [activeRole, setActiveRole] = useState<'GUARDIAN' | 'STUDENT' | 'TEACHER'>('GUARDIAN');
  const [selectedWardId, setSelectedWardIdState] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchContext = useCallback(
    async (roleOverride?: 'GUARDIAN' | 'STUDENT' | 'TEACHER', schoolIdOverride?: string) => {
      if (!isAuthenticated) {
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      setError(null);

      try {
        const queryParams = new URLSearchParams();
        if (roleOverride) queryParams.set('role', roleOverride);
        if (schoolIdOverride) queryParams.set('schoolId', schoolIdOverride);

        const qs = queryParams.toString();
        const res = await apiFetch<any>(`api/v1/portal/context${qs ? `?${qs}` : ''}`);

        if (res.success && res.data) {
          const { user: userData, availableExperiences: expData, activeContext: actCtx } = res.data;
          setUser(userData);
          setAvailableExperiences(expData || []);
          setActiveContext(actCtx);

          // Resolve active role
          let resolvedRole: 'GUARDIAN' | 'STUDENT' | 'TEACHER' = 'GUARDIAN';
          if (actCtx?.activeRole === 'TEACHER') {
            resolvedRole = 'TEACHER';
          } else if (actCtx?.activeRole === 'STUDENT') {
            resolvedRole = 'STUDENT';
          } else if (actCtx?.activeRole === 'GUARDIAN') {
            resolvedRole = 'GUARDIAN';
          }
          setActiveRole(resolvedRole);

          // Resolve active ward for Guardian
          if (actCtx?.guardianData?.wards && actCtx.guardianData.wards.length > 0) {
            setSelectedWardIdState((prev) => {
              if (prev && actCtx.guardianData.wards.some((w: WardSummary) => w.wardId === prev)) {
                return prev;
              }
              return actCtx.guardianData.wards[0].wardId;
            });
          } else {
            setSelectedWardIdState(null);
          }
        } else {
          setError(res.message || 'Failed to load portal context');
        }
      } catch (err: any) {
        setError(err.message || 'Error connecting to portal services');
      } finally {
        setIsLoading(false);
      }
    },
    [isAuthenticated]
  );

  useEffect(() => {
    if (!authLoading) {
      fetchContext();
    }
  }, [authLoading, fetchContext]);

  const switchRole = useCallback(
    async (newRole: 'GUARDIAN' | 'STUDENT' | 'TEACHER') => {
      await fetchContext(newRole, activeContext?.activeSchool?.id);
    },
    [fetchContext, activeContext]
  );

  const switchSchool = useCallback(
    async (newSchoolId: string) => {
      await fetchContext(activeRole, newSchoolId);
    },
    [fetchContext, activeRole]
  );

  const setSelectedWardId = useCallback((wardId: string) => {
    setSelectedWardIdState(wardId);
  }, []);

  const selectedWard = useMemo(() => {
    if (!activeContext?.guardianData?.wards || !selectedWardId) return null;
    return activeContext.guardianData.wards.find((w) => w.wardId === selectedWardId) || null;
  }, [activeContext, selectedWardId]);

  const value = useMemo(
    () => ({
      user,
      availableExperiences,
      activeContext,
      activeRole,
      selectedWardId,
      selectedWard,
      setSelectedWardId,
      switchRole,
      switchSchool,
      isLoading: authLoading || isLoading,
      error,
      refreshContext: () => fetchContext(activeRole, activeContext?.activeSchool?.id),
    }),
    [
      user,
      availableExperiences,
      activeContext,
      activeRole,
      selectedWardId,
      selectedWard,
      setSelectedWardId,
      switchRole,
      switchSchool,
      authLoading,
      isLoading,
      error,
      fetchContext,
    ]
  );

  return <PortalContext.Provider value={value}>{children}</PortalContext.Provider>;
}

export function usePortal() {
  const context = useContext(PortalContext);
  if (!context) {
    throw new Error('usePortal must be used within a PortalProvider');
  }
  return context;
}
