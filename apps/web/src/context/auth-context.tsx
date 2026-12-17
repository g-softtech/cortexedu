'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { apiFetch, setAccessToken, getAccessToken } from '@/lib/api-client';
import { PLATFORM_ROOT_WORKSPACE } from '@/lib/workspace-mode';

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
  campusCode?: string | null;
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
  setSupportWorkspaceOverride: (session: { schoolId: string; tenantId: string; schoolName: string; schoolCode: string; tenantName: string } | null) => void;
  isReadOnlySupportMode: boolean;
  canMutateSchoolData: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [supportWorkspaceOverride, setSupportWorkspaceOverrideState] = useState<ActiveWorkspace | null>(null);
  const setSupportWorkspaceOverride = (
    session: { schoolId: string; tenantId: string; schoolName: string; schoolCode: string; tenantName: string } | null,
  ) => {
    if (!session) {
      setSupportWorkspaceOverrideState(null);
      return;
    }
    setSupportWorkspaceOverrideState({
      tenantId: session.tenantId,
      tenantName: session.tenantName,
      schoolId: session.schoolId,
      schoolName: session.schoolName,
      schoolCode: session.schoolCode,
      role: 'SUPER_ADMIN',
    } as ActiveWorkspace);
  };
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

  const persistActiveWorkspace = useCallback((ws: ActiveWorkspace | null) => {
    setActiveWorkspace(ws);
    if (typeof window !== 'undefined') {
      try {
        if (ws) {
          sessionStorage.setItem('schoolos_active_workspace', JSON.stringify(ws));
          localStorage.setItem('schoolos_active_workspace', JSON.stringify(ws));
        } else {
          sessionStorage.removeItem('schoolos_active_workspace');
          localStorage.removeItem('schoolos_active_workspace');
        }
      } catch {}
    }
  }, []);

  const selectWorkspace = useCallback(async (tenantId: string, schoolId?: string, campusId?: string): Promise<ActiveWorkspace> => {
    const res = await apiFetch<{ activeWorkspace: ActiveWorkspace }>('api/v1/auth/select-workspace', {
      method: 'POST',
      body: JSON.stringify({ tenantId, schoolId, campusId }),
    });

    if (!res.data?.activeWorkspace) {
      throw new Error(res.message || "Failed to switch workspace");
    }

    persistActiveWorkspace(res.data.activeWorkspace);
    return res.data.activeWorkspace;
  }, [persistActiveWorkspace]);

  useEffect(() => {
    const token = getAccessToken();
    if (token) {
      fetchIdentity()
        .then(async (userData) => {
          if (userData) {
            if (userData.platformRole === 'SUPER_ADMIN') {
              // Ensure Super Admin session initializes on explicit platform-root rather than inheriting a stale/implicit school
              const hasStoredPlatform = activeWorkspace?.type === 'PLATFORM';
              if (!hasStoredPlatform) {
                try {
                  await selectWorkspace('platform-root');
                } catch {
                  persistActiveWorkspace(PLATFORM_ROOT_WORKSPACE);
                }
              }
            }
            await loadWorkspaces();
          }
        })
        .finally(() => setIsLoading(false));
    } else {
      setIsLoading(false);
    }
  }, [fetchIdentity, loadWorkspaces, selectWorkspace, persistActiveWorkspace]);

  const login = async (token: string): Promise<UserContext> => {
    setAccessToken(token);
    const context = await fetchIdentity();
    if (!context) {
      throw new Error("Unable to load user identity context");
    }
    if (context.platformRole === 'SUPER_ADMIN') {
      try {
        await selectWorkspace('platform-root');
      } catch {
        persistActiveWorkspace(PLATFORM_ROOT_WORKSPACE);
      }
    } else {
      persistActiveWorkspace(null);
    }
    await loadWorkspaces();
    return context;
  };

  const logout = async () => {
    try {
      await apiFetch('api/v1/auth/logout', { method: 'POST' });
    } catch {
      // safe fallback
    } finally {
      setAccessToken(null);
      setUser(null);
      persistActiveWorkspace(null);
      setWorkspaces([]);
      if (typeof window !== 'undefined') {
        try {
          sessionStorage.removeItem('schoolos_user');
          localStorage.removeItem('schoolos_user');
        } catch {}
      }
    }
  };

  const isReadOnlySupportMode = Boolean(user?.platformRole === 'SUPER_ADMIN' && supportWorkspaceOverride);
  const canMutateSchoolData = !isReadOnlySupportMode;
  const effectiveActiveWorkspace = isReadOnlySupportMode
    ? supportWorkspaceOverride
    : activeWorkspace;

  return (
    <AuthContext.Provider
      value={{
        user,
        activeWorkspace: effectiveActiveWorkspace,
        workspaces,
        isAuthenticated: !!user,
        isLoading,
        login,
        logout,
        selectWorkspace,
        refreshIdentity: fetchIdentity,
        loadWorkspaces,
        setSupportWorkspaceOverride,
        isReadOnlySupportMode,
        canMutateSchoolData,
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
