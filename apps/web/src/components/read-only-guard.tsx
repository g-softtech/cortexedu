'use client';

import React from 'react';
import { useAuth } from '@/context/auth-context';

/**
 * Hides school-management mutation controls when the operator is in
 * Read-Only Support Access Mode, without altering ordinary school-user
 * role/permission checks.
 */
export function ReadOnlyGuard({
  children,
  fallback = null,
}: {
  children: React.ReactNode;
  fallback?: React.ReactNode;
}) {
  const { isReadOnlySupportMode } = useAuth();
  if (isReadOnlySupportMode) {
    return <>{fallback}</>;
  }
  return <>{children}</>;
}
