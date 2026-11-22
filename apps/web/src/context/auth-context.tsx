'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { apiFetch, setAccessToken, getAccessToken } from '@/lib/api-client';

export interface UserContext {
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  platformRole: string;
  portalType: string;
  accessLevel?: string;
  tenantId?: string | null;
  tenantName?: string | null;
  schoolId?: string | null;
  schoolName?: string | null;
  campusId?: string | null;
  campusName?: string | null;
  roles?: string[];
  redirectUrl?: string;
}

export interface CampusWorkspace {
  campusId: string;
  campusName: string;
  campusCode: string;
  isAuthorized: boolean;
}

export interface SchoolWorkspace {
  schoolId: string;
  schoolName: string;
  schoolCode: string;
  accessType: 'ORGANIZATION_WIDE' | 'SCHOOL_WIDE' | 'CAMPUS_RESTRICTED';
  campuses: CampusWorkspace[];
}

export interface TenantWorkspace {
  type: 'TENANT';
  tenantId: string;
  tenantName: string;
  slug: string;
  roles?: string[];
  isOrganizationWide: boolean;
  accessLevel: string;
  schools: SchoolWorkspace[];
}

export interface PlatformWorkspace {
  type: 'PLATFORM';
  id: string;
  name: string;
  role: string;
  accessLevel: string;
}

export type WorkspaceItem = PlatformWorkspace | TenantWorkspace;

export interface ActiveWorkspace {
  type: string;
  id?: string;
  name?: string;
  tenantId?: string;
  tenantName?: string;
  slug?: string;
  schoolId?: string | null;
  schoolName?: string | null;
  schoolCode?: string | null;
  campusId?: string | null;
  campusName?: string | null;
  campusCode?: string | null;
  accessLevel?: string;
  role?: string;
  roles?: string[];
}

interface AuthContextType {
  user: UserContext | null;
  activeWorkspace: ActiveWorkspace | null;
  workspaces: WorkspaceItem[];
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (token: string) => Promise<UserContext>;
  logout: () => Promise<void>;
  selectWorkspace: (tenantId: string, schoolId?: string, campusId?: string) => Promise<ActiveWorkspace>;
  refreshIdentity: () => Promise<UserContext | null>;
  loadWorkspaces: () => Promise<WorkspaceItem[]>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserContext | null>(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = sessionStorage.getItem('schoolos_user') || localStorage.getItem('schoolos_user');
        if (stored) {
          const parsed = JSON.parse(stored);
          return parsed.user || parsed;
        }
      } catch {}
    }
    return null;
  });
  const [activeWorkspace, setActiveWorkspace] = useState<ActiveWorkspace | null>(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = sessionStorage.getItem('schoolos_active_workspace') || localStorage.getItem('schoolos_active_workspace');
        if (stored) return JSON.parse(stored);
      } catch {}
    }
    return null;
  });
  const [workspaces, setWorkspaces] = useState<WorkspaceItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const token = sessionStorage.getItem('schoolos_session_token') || localStorage.getItem('schoolos_session_token');
      const stored = sessionStorage.getItem('schoolos_user') || localStorage.getItem('schoolos_user');
      if (token && stored) return false;
      if (!token) return false;
    }
    return true;
  });

  const fetchIdentity = useCallback(async (): Promise<UserContext | null> => {
    try {
      const res = await apiFetch<UserContext>('api/v1/auth/me');
      if (res.data) {
        setUser(res.data);
        if (typeof window !== 'undefined') {
          try {
            sessionStorage.setItem('schoolos_user', JSON.stringify(res.data));
            localStorage.setItem('schoolos_user', JSON.stringify(res.data));
          } catch {}
        }
        return res.data;
      }
      return null;
    } catch {
      setUser(null);
      setAccessToken(null);
      if (typeof window !== 'undefined') {
        try {
          sessionStorage.removeItem('schoolos_user');
          localStorage.removeItem('schoolos_user');
        } catch {}
      }
      return null;
    }
  }, []);

  const loadWorkspaces = useCallback(async (): Promise<WorkspaceItem[]> => {
    try {
      const res = await apiFetch<WorkspaceItem[]>('api/v1/auth/workspaces');
      if (res.data) {
        setWorkspaces(res.data);
        return res.data;
      }
      return [];
    } catch {
      setWorkspaces([]);
      return [];
    }
  }, []);

  useEffect(() => {
    const token = getAccessToken();
    if (token) {
      fetchIdentity()
        .then(async (userData) => {
          if (userData) {
            await loadWorkspaces();
          }
        })
        .finally(() => setIsLoading(false));
    } else {
      setIsLoading(false);
    }
  }, [fetchIdentity, loadWorkspaces]);

  const login = async (token: string): Promise<UserContext> => {
    setAccessToken(token);
    const context = await fetchIdentity();
    if (!context) {
      throw new Error("Unable to load user identity context");
    }
    await loadWorkspaces();
    return context;
  };

  const selectWorkspace = async (tenantId: string, schoolId?: string, campusId?: string): Promise<ActiveWorkspace> => {
    const res = await apiFetch<{ activeWorkspace: ActiveWorkspace }>('api/v1/auth/select-workspace', {
      method: 'POST',
      body: JSON.stringify({ tenantId, schoolId, campusId }),
    });

    if (!res.data?.activeWorkspace) {
      throw new Error(res.message || "Failed to switch workspace");
    }

    setActiveWorkspace(res.data.activeWorkspace);
    if (typeof window !== 'undefined') {
      try {
        sessionStorage.setItem('schoolos_active_workspace', JSON.stringify(res.data.activeWorkspace));
        localStorage.setItem('schoolos_active_workspace', JSON.stringify(res.data.activeWorkspace));
      } catch {}
    }
    return res.data.activeWorkspace;
  };

  const logout = async () => {
    try {
      await apiFetch('api/v1/auth/logout', { method: 'POST' });
    } catch {
      // safe fallback
    } finally {
      setAccessToken(null);
      setUser(null);
      setActiveWorkspace(null);
      setWorkspaces([]);
      if (typeof window !== 'undefined') {
        try {
          sessionStorage.removeItem('schoolos_user');
          localStorage.removeItem('schoolos_user');
        } catch {}
      }
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        activeWorkspace,
        workspaces,
        isAuthenticated: !!user,
        isLoading,
        login,
        logout,
        selectWorkspace,
        refreshIdentity: fetchIdentity,
        loadWorkspaces,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
