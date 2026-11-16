'use client';

import { useAuth } from '@/contexts/AuthContext';

/** The role that can see everything a standard user sees and change nothing. */
export const VIEWER_ROLE = 'viewer';

/**
 * Whether the signed-in person may change anything.
 *
 * This is for the INTERFACE, not for security. Every change is refused by the
 * gateway whatever the browser does — see middleware/readonly.go in vsay-auth,
 * which is where the rule actually lives and where it is tested. Hiding a
 * button here only saves somebody the trouble of pressing something that was
 * always going to come back "403".
 *
 * Which is worth doing: a page full of controls that all fail is a worse
 * answer than a page that says plainly what this account is for.
 */
export function useCanEdit(): boolean {
  const { user } = useAuth();
  return user?.role !== VIEWER_ROLE;
}

/** Whether the signed-in person holds the Viewer role. */
export function useIsViewer(): boolean {
  const { user } = useAuth();
  return user?.role === VIEWER_ROLE;
}
