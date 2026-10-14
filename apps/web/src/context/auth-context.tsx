'use client';

import React, { createContext, useContext, useState, useEffect } from 'react';
import { apiFetch, setAccessToken, getAccessToken, hasActiveSessionIndicator } from '@/lib/api-client';

export interface UserContext {
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  platformRole: string;
  portalType: string;
  tenantId?: string | null;
  tenantName?: string | null;
  schoolId?: string | null;
  schoolName?: string | null;
  roles?: string[];
  redirectUrl?: string;
}

interface AuthContextType {
  user: UserContext | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (token: string, userSummary?: any) => Promise<UserContext>;
  logout: () => Promise<void>;
  refreshIdentity: () => Promise<UserContext | null>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserContext | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const fetchIdentity = async (): Promise<UserContext | null> => {
    try {
      const res = await apiFetch<UserContext>('api/v1/auth/me');
      if (res.data) {
        setUser(res.data);
        return res.data;
      }
      return null;
    } catch (err) {
      setUser(null);
      setAccessToken(null);
      return null;
    }
  };

  useEffect(() => {
    // On page reload, if session indicator was present but token in-memory is lost:
    // in strict in-memory model, reload prompts sign-in or fetches refresh token.
    if (getAccessToken()) {
      fetchIdentity().finally(() => setIsLoading(false));
    } else {
      setIsLoading(false);
    }
  }, []);

  const login = async (token: string, userSummary?: any): Promise<UserContext> => {
    setAccessToken(token);
    const context = await fetchIdentity();
    if (!context) {
      throw new Error("Unable to load user identity context");
    }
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
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        isLoading,
        login,
        logout,
        refreshIdentity: fetchIdentity,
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
