'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { can as canWith, type Level, type PermissionSet } from '@/lib/permissions';

interface PermissionsValue {
  permissions: PermissionSet;
  /** Whether this person holds at least `want` on `feature`. */
  can: (feature: string, want?: Level) => boolean;
  /** The role's display name — "Approver", not "approver". */
  roleName: string;
  /** False until the permission set has arrived. Used to hold a page back
   *  rather than draw it empty and then fill it in, which reads as the
   *  product having lost the person's access for a moment. */
  ready: boolean;
}

const PermissionsContext = createContext<PermissionsValue | undefined>(undefined);

/**
 * What the signed-in person may do, for deciding what to DRAW.
 *
 * Not a security boundary, and the distinction matters enough to say twice:
 * the gateway refuses every request the role does not allow, whatever this
 * believes. Hiding a control here saves somebody pressing something that was
 * always going to come back 403 — a page full of buttons that all fail is a
 * worse answer than a page that shows what the account is for.
 *
 * It reads the set the SERVER resolved and sent on /api/users/me. It does not
 * compute permissions from the role string, and it does not read them from
 * localStorage, because both would be the browser deciding its own access.
 */
export function PermissionsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();

  const value = useMemo<PermissionsValue>(() => {
    const permissions = (user?.permissions ?? {}) as PermissionSet;
    return {
      permissions,
      can: (feature: string, want: Level = 'viewer') => canWith(permissions, feature, want),
      roleName: user?.role_name || user?.role || '',
      ready: user != null,
    };
  }, [user]);

  return <PermissionsContext.Provider value={value}>{children}</PermissionsContext.Provider>;
}

export function usePermissions(): PermissionsValue {
  const ctx = useContext(PermissionsContext);
  if (!ctx) {
    throw new Error('usePermissions must be used within a PermissionsProvider');
  }
  return ctx;
}

/** Shorthand for the common check. */
export function useCan(): (feature: string, want?: Level) => boolean {
  return usePermissions().can;
}
