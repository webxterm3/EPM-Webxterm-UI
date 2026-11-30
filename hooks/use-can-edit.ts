'use client';

import { useCan, usePermissions } from '@/contexts/PermissionsContext';
import { F } from '@/lib/permissions';

/** The role id of the built-in read-only role. */
export const VIEWER_ROLE = 'viewer';

/**
 * Whether the signed-in person may change anything on a machine.
 *
 * Kept as a hook of its own rather than unpicked into `can()` calls, because
 * its callers ask a coarser question than the permission model answers:
 * "should this machine page offer actions at all". Now expressed as the
 * permission it always meant — can they run a command on a machine — rather
 * than as "are they not the viewer role", which a custom role could never
 * satisfy.
 *
 * Still for the INTERFACE, not for security. Every change is refused by the
 * gateway whatever the browser does; hiding a control saves somebody pressing
 * something that was always going to come back 403.
 */
export function useCanEdit(): boolean {
  const can = useCan();
  return can(F.commands, 'manager') || can(F.accounts, 'manager');
}

/**
 * Whether the signed-in person can only look.
 *
 * True for anybody who holds no managing level anywhere on a machine — the
 * built-in Viewer, and any custom role built the same way. It used to be a
 * comparison against the literal role name, which is exactly what a custom
 * role breaks: an "Auditor" with viewer everywhere was not called "viewer",
 * so the notice never appeared and every action looked available.
 */
export function useIsViewer(): boolean {
  // Both hooks called before anything is combined. Written as
  // `ready && !useCanEdit()` the && would short-circuit, so useCanEdit would
  // not run on the renders where ready is false — a different number of
  // hooks on different renders, which React matches by call order.
  const { ready } = usePermissions();
  const canEdit = useCanEdit();
  return ready && !canEdit;
}
