import { Level, LEVELS } from './roles-api';

export type { Level };

/** Feature keys, mirrored from internal/middleware/features.go.
 *
 *  Written out rather than fetched because the portal uses them at build
 *  time, in JSX, where a typo should be a compile error rather than a
 *  permission that silently never matches. The drift risk is real and is why
 *  they are all in one object: a key renamed on the server shows up here as
 *  "this tab is hidden from everybody", which somebody notices, rather than
 *  as "this tab is shown to everybody", which nobody does. */
export const F = {
  machines: 'machines.list',
  terminal: 'machines.terminal',
  remote: 'machines.remote',
  commands: 'machines.commands',
  accounts: 'machines.accounts',
  applications: 'machines.applications',
  machineLogs: 'machines.logs',
  sessions: 'machines.sessions',
  machineAccess: 'machines.access',
  agentUpdate: 'machines.agent',

  appPolicies: 'policies.applications',
  privPolicies: 'policies.privileges',
  accessPolicy: 'policies.remoteaccess',

  myRequests: 'requests.mine',
  approveRequests: 'requests.approve',

  users: 'org.users',
  groups: 'org.groups',
  roles: 'org.roles',
  organizations: 'org.organizations',
  directory: 'org.directory',

  audit: 'audit',
  logArchive: 'logmanagement',
  packages: 'packages',
  deployments: 'deployments',
  community: 'community',
  fleetConfig: 'fleet.config',
  branding: 'settings.branding',
  mfa: 'settings.mfa',
  oidc: 'settings.oidc',
  license: 'license',
  metrics: 'metrics',
} as const;

export type FeatureKey = (typeof F)[keyof typeof F];

/** What a person holds, as /api/users/me reports it. */
export type PermissionSet = Partial<Record<string, Level>>;

const ORDER: Record<Level, number> = { none: 0, viewer: 1, manager: 2, admin: 3 };

/** Whether a permission set grants at least `want` on `feature`.
 *
 *  The levels are ordered — admin contains manager contains viewer — so the
 *  whole check is one comparison, exactly as it is on the server. An
 *  unrecognised level counts as none, the same way the server treats it: a
 *  value this build does not understand must grant nothing. */
export function can(permissions: PermissionSet | null | undefined, feature: string, want: Level = 'viewer'): boolean {
  if (want === 'none') return true;
  const held = permissions?.[feature];
  const heldOrder = held && LEVELS.includes(held) ? ORDER[held] : 0;
  return heldOrder >= ORDER[want];
}
