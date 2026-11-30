'use client';

import { useMemo, useState } from 'react';
import { Eye, Lock, Loader2, ShieldCheck, Sliders, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import {
  FeatureDefinition,
  LEVELS,
  Level,
  RoleSummary,
  describeRole,
  levelOf,
} from '@/lib/roles-api';

/** What each level means, said once at the top rather than thirty-one times. */
const LEVEL_MEANING: Record<Level, string> = {
  none: 'Not shown at all',
  viewer: 'Can see it',
  manager: 'Can use it, but not create or delete',
  admin: 'Can create, change and delete',
};

interface Props {
  role: RoleSummary;
  features: FeatureDefinition[];
  saving: boolean;
  onSave: (name: string, description: string, permissions: Record<string, Level>) => void;
  onCancel: () => void;
}

/**
 * The role builder: a level per feature, grouped by area.
 *
 * A grid rather than a list of checkboxes because the levels are ORDERED —
 * admin contains manager contains viewer — and four checkboxes per row would
 * let somebody tick admin without manager, which means nothing. A single
 * choice per row cannot express the impossible state.
 */
export function RoleBuilder({ role, features, saving, onSave, onCancel }: Props) {
  const [name, setName] = useState(role.name);
  const [description, setDescription] = useState(role.description);
  const [permissions, setPermissions] = useState<Record<string, Level>>({ ...role.permissions });

  const groups = useMemo(() => {
    const byGroup = new Map<string, FeatureDefinition[]>();
    for (const f of features) {
      const list = byGroup.get(f.group) ?? [];
      list.push(f);
      byGroup.set(f.group, list);
    }
    return Array.from(byGroup.entries());
  }, [features]);

  const locked = new Set(role.locked ?? []);
  const summary = describeRole(permissions, features);

  const setLevel = (key: string, level: Level) =>
    setPermissions((prev) => ({ ...prev, [key]: level }));

  /** Sets every feature in a group at once. Thirty-one rows is a lot of
   *  clicking, and most roles are "viewer everywhere, then one exception" —
   *  which is exactly the Approver. */
  const setGroup = (group: FeatureDefinition[], level: Level) =>
    setPermissions((prev) => {
      const next = { ...prev };
      for (const f of group) {
        if (!locked.has(f.key)) next[f.key] = level;
      }
      return next;
    });

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="role-name">Name</Label>
          <Input
            id="role-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Approver"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="role-description">Description</Label>
          <Input
            id="role-description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Approves access requests and changes nothing else"
          />
        </div>
      </div>

      {/* The grid says what is set; this says what it adds up to. Without it
          somebody has to read thirty-one rows to answer the only question
          they have, which is what this person can actually do. */}
      <div className="flex items-start gap-3 rounded-lg border border-border/60 bg-muted/40 p-3">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
        <div className="min-w-0">
          <p className="text-sm font-medium">{name || 'This role'}</p>
          <p className="text-sm text-muted-foreground">{summary}</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
        {LEVELS.map((level) => (
          <span key={level}>
            <span className="font-medium capitalize text-foreground">{level}</span>
            {' — '}
            {LEVEL_MEANING[level]}
          </span>
        ))}
      </div>

      <div className="space-y-6">
        {groups.map(([group, groupFeatures]) => (
          <div key={group} className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-semibold">{group}</h4>
              <div className="flex items-center gap-1">
                <span className="mr-1 text-xs text-muted-foreground">Set all:</span>
                {LEVELS.map((level) => (
                  <Button
                    key={level}
                    size="sm"
                    variant="ghost"
                    className="h-6 px-2 text-xs capitalize"
                    onClick={() => setGroup(groupFeatures, level)}
                  >
                    {level}
                  </Button>
                ))}
              </div>
            </div>

            <div className="overflow-hidden rounded-lg border border-border/60">
              {groupFeatures.map((f, i) => {
                const current = levelOf(permissions, f.key);
                const isLocked = locked.has(f.key);
                return (
                  <div
                    key={f.key}
                    className={cn(
                      'flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between',
                      i > 0 && 'border-t border-border/60',
                      isLocked && 'bg-muted/40',
                    )}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium">{f.name}</span>
                        {isLocked && (
                          <Badge variant="outline" className="gap-1 text-[10px]">
                            <Lock className="h-3 w-3" />
                            Locked
                          </Badge>
                        )}
                        {f.portal_only && (
                          <Badge variant="outline" className="gap-1 text-[10px]">
                            <Eye className="h-3 w-3" />
                            Page only
                          </Badge>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {isLocked
                          ? 'Pinned to admin on this role: without it nobody could change a role again.'
                          : `Manager here: ${lowerFirst(f.manages)}`}
                      </p>
                    </div>

                    <div className="flex shrink-0 overflow-hidden rounded-md border border-border/60">
                      {LEVELS.map((level) => (
                        <button
                          key={level}
                          type="button"
                          disabled={isLocked}
                          onClick={() => setLevel(f.key, level)}
                          className={cn(
                            'px-2.5 py-1 text-xs capitalize transition-colors',
                            current === level
                              ? 'bg-primary text-primary-foreground'
                              : 'text-muted-foreground hover:bg-muted',
                            isLocked && 'cursor-not-allowed opacity-60',
                          )}
                          aria-pressed={current === level}
                        >
                          {level}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-border/60 pt-4">
        <Button variant="ghost" onClick={onCancel} disabled={saving}>
          <X className="mr-2 h-4 w-4" />
          Cancel
        </Button>
        <Button onClick={() => onSave(name, description, permissions)} disabled={saving || !name.trim()}>
          {saving ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Sliders className="mr-2 h-4 w-4" />
          )}
          Save role
        </Button>
      </div>
    </div>
  );
}

function lowerFirst(s: string): string {
  return s.charAt(0).toLowerCase() + s.slice(1);
}
