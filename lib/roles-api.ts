import { apiRequest } from './api-client';

/** How much of a feature a role gets. Ordered: each contains the one below. */
export type Level = 'none' | 'viewer' | 'manager' | 'admin';

export const LEVELS: Level[] = ['none', 'viewer', 'manager', 'admin'];

/** One row of the role builder: one screen, or one tab of one screen. */
export interface FeatureDefinition {
  key: string;
  name: string;
  group: string;
  /** What MANAGER means for this feature, in words.
   *
   *  Shown beside every row, and the reason the builder is usable at all:
   *  "manage" means something different for a policy than for an access
   *  request, and somebody choosing a level for thirty-one features is
   *  guessing without it. */
  manages: string;
  /** This feature governs a screen and no endpoint — the licence state, the
   *  metrics endpoint and the agent downloads are readable by everyone for
   *  reasons that have nothing to do with roles. Said out loud so nobody
   *  wonders why setting it changed nothing they could measure. */
  portal_only: boolean;
}

export interface RoleSummary {
  id: string;
  name: string;
  description: string;
  /** One of the four defaults. Editable, never deletable: deleting a
   *  built-in's row restores the original rather than removing the role. */
  built_in: boolean;
  /** A built-in whose permissions have been changed from the definition in
   *  code. This is what "Reset" is offered against. */
  edited: boolean;
  permissions: Record<string, Level>;
  /** How many people hold this role. The two questions asked of a role list
   *  are "can I delete this" and "does anybody use it". */
  holders: number;
  /** Features this role may not be without. Without them nobody could ever
   *  change a role again. */
  locked?: string[];
}

export interface RoleCatalogue {
  roles: RoleSummary[];
  features: FeatureDefinition[];
  levels: Level[];
}

export interface RoleInput {
  id: string;
  name: string;
  description: string;
  permissions: Record<string, Level>;
}

export interface SaveRoleResult {
  role: string;
  /** Permissions the server pinned back to admin. Reported so nobody
   *  discovers later that a level they set is not the one stored. */
  forced: string[] | null;
  message: string;
}

export const rolesAPI = {
  /** Every role in the organisation, plus the catalogue to build one from. */
  catalogue: async (token: string): Promise<RoleCatalogue> =>
    apiRequest<RoleCatalogue>('/roles/catalogue', { token }),

  create: async (token: string, role: RoleInput): Promise<SaveRoleResult> =>
    apiRequest<SaveRoleResult>('/roles', {
      token,
      method: 'POST',
      body: JSON.stringify(role),
    }),

  update: async (token: string, role: RoleInput): Promise<SaveRoleResult> =>
    apiRequest<SaveRoleResult>(`/roles/${encodeURIComponent(role.id)}`, {
      token,
      method: 'PUT',
      body: JSON.stringify(role),
    }),

  /** Deletes a custom role, or resets a built-in to its original definition.
   *
   *  The same call for both because it is the same row: a built-in exists in
   *  code and only its EDITS are stored, so removing the row is how the
   *  original comes back. */
  remove: async (token: string, id: string): Promise<{ message: string; reset: boolean }> =>
    apiRequest<{ message: string; reset: boolean }>(`/roles/${encodeURIComponent(id)}`, {
      token,
      method: 'DELETE',
    }),
};

/** Reads a level, treating anything missing or unknown as none.
 *
 *  Unknown rather than defaulting to viewer: a level this build does not
 *  understand must grant nothing, the same way the server treats it. */
export function levelOf(permissions: Record<string, Level> | null | undefined, key: string): Level {
  const value = permissions?.[key];
  return LEVELS.includes(value as Level) ? (value as Level) : 'none';
}

/** Describes a role in one sentence somebody can check at a glance.
 *
 *  The grid says what is set; this says what it adds up to. Without it an
 *  administrator has to read thirty-one rows to answer "so what can this
 *  person actually do", which is the only question they have. */
export function describeRole(
  permissions: Record<string, Level>,
  features: FeatureDefinition[],
): string {
  const at = (level: Level) =>
    features.filter((f) => levelOf(permissions, f.key) === level);

  const admin = at('admin');
  const manager = at('manager');
  const viewer = at('viewer');

  if (admin.length === features.length) return 'Can do everything, everywhere.';
  if (admin.length === 0 && manager.length === 0 && viewer.length === 0) {
    return 'Can do nothing yet — every feature is set to none.';
  }

  const parts: string[] = [];
  if (viewer.length > 0) parts.push(`sees ${count(viewer.length, features.length)}`);
  if (manager.length > 0) parts.push(`manages ${names(manager)}`);
  if (admin.length > 0) parts.push(`fully controls ${names(admin)}`);

  const sentence = parts.join(', ');
  return sentence.charAt(0).toUpperCase() + sentence.slice(1) + '.';
}

function count(n: number, total: number): string {
  if (n === total) return 'everything';
  return `${n} area${n === 1 ? '' : 's'}`;
}

function names(features: FeatureDefinition[]): string {
  const shown = features.slice(0, 3).map((f) => f.name.toLowerCase());
  if (features.length <= 3) return joinWords(shown);
  return `${joinWords(shown)} and ${features.length - 3} more`;
}

function joinWords(words: string[]): string {
  if (words.length <= 1) return words[0] ?? '';
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}
