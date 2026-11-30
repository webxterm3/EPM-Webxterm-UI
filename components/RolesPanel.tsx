'use client';

import { useCallback, useEffect, useState } from 'react';
import { Loader2, Lock, Plus, RotateCcw, ShieldCheck, Trash2, Users } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/contexts/AuthContext';
import { useCan } from '@/contexts/PermissionsContext';
import { F } from '@/lib/permissions';
import { RoleBuilder } from '@/components/RoleBuilder';
import {
  FeatureDefinition,
  Level,
  RoleSummary,
  describeRole,
  rolesAPI,
} from '@/lib/roles-api';

/**
 * Organisation → Roles.
 *
 * Creating a role is the power to grant any power — including the power to
 * create roles — so writing is a super administrator's. An administrator sees
 * the list and assigns roles to people, which is the other half of the same
 * feature and a different job.
 */
export function RolesPanel({ onRolesChanged }: { onRolesChanged?: () => void }) {
  const { token } = useAuth();
  const can = useCan();
  const { toast } = useToast();

  const [roles, setRoles] = useState<RoleSummary[]>([]);
  const [features, setFeatures] = useState<FeatureDefinition[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<RoleSummary | null>(null);

  // Whether the open dialog is creating a role rather than editing one.
  //
  // Held separately from editing.id, which used to stand in for it. That was
  // a bug with an exact shape: the Identifier field was rendered only while
  // editing.id was empty, so typing the FIRST character filled the id, the
  // condition went false, and the field unmounted mid-keystroke — the dialog
  // turned into the edit form with a one-letter name. The thing being typed
  // into decided whether it existed.
  const [creating, setCreating] = useState(false);

  // Both flags set together at every entry point. Relying on "creating is
  // already false by the time we get here" is how two pieces of state that
  // describe one thing drift apart.
  const openForEdit = (role: RoleSummary) => {
    setCreating(false);
    setEditing(role);
  };

  const openForCreate = () => {
    setCreating(true);
    setEditing(blankRole());
  };
  const [saving, setSaving] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState<RoleSummary | null>(null);

  // Admin on Roles, not "is a super admin". They are the same people today —
  // only Super Administrator holds it — but written this way an organisation
  // can build a role that manages roles without being able to do everything
  // else, which is the entire point of the feature.
  const canWrite = can(F.roles, 'admin');

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const data = await rolesAPI.catalogue(token);
      setRoles(data.roles ?? []);
      setFeatures(data.features ?? []);
    } catch (error: any) {
      toast({
        title: 'Could not load roles',
        description: error.message,
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [token, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const save = async (name: string, description: string, permissions: Record<string, Level>) => {
    if (!token || !editing) return;

    // Checked here rather than left to the server, because the Save button
    // lives in RoleBuilder and RoleBuilder has no idea an identifier exists.
    // Without this, saving a new role with an empty one is a round trip to
    // be told something the form could have said immediately.
    if (creating && !editing.id.trim()) {
      toast({
        title: 'This role needs an identifier',
        description:
          'Lower-case letters, digits, hyphens and underscores — 3 to 40 characters. ' +
          'It is stored on everybody who holds the role, so it cannot be changed later.',
        variant: 'destructive',
      });
      return;
    }

    setSaving(true);
    try {
      const input = { id: editing.id, name, description, permissions };
      const result = creating
        ? await rolesAPI.create(token, input)
        : await rolesAPI.update(token, input);

      // The server pins two permissions on the Super Administrator role and
      // says which. Repeating that here is the difference between somebody
      // knowing a level was overridden and discovering it later.
      toast({ title: 'Role saved', description: result.message });
      setEditing(null);
      load();
    } catch (error: any) {
      toast({ title: 'Could not save the role', description: error.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const remove = async (role: RoleSummary) => {
    if (!token) return;
    try {
      const result = await rolesAPI.remove(token, role.id);
      toast({ title: result.reset ? 'Reset' : 'Deleted', description: result.message });
      setConfirmRemove(null);
      load();
      onRolesChanged?.();
    } catch (error: any) {
      toast({ title: 'Could not remove the role', description: error.message, variant: 'destructive' });
    }
  };

  if (loading) {
    return (
      <Card className="glass-card">
        <CardContent className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </CardContent>
      </Card>
    );
  }

  const builtIn = roles.filter((r) => r.built_in);
  const custom = roles.filter((r) => !r.built_in);

  return (
    <div className="space-y-6">
      <Card className="glass-card">
        <CardHeader className="flex flex-row items-start justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-primary" />
              Roles
            </CardTitle>
            <CardDescription>
              A role says, for each screen, whether its holder sees nothing, views, manages, or
              administers it.
            </CardDescription>
          </div>
          {canWrite && (
            <Button
              onClick={openForCreate}
              className="shrink-0 gap-2"
            >
              <Plus className="h-4 w-4" />
              New role
            </Button>
          )}
        </CardHeader>

        <CardContent className="space-y-6">
          {!canWrite && (
            <p className="rounded-lg border border-border/60 bg-muted/40 p-3 text-sm text-muted-foreground">
              Only a super administrator can create or change roles — creating one is the power to
              grant any power. You can assign these roles to people on the Users tab.
            </p>
          )}

          <RoleList
            title="Built in"
            caption="The four defaults. They can be edited, and reset back to the original."
            roles={builtIn}
            features={features}
            canWrite={canWrite}
            onEdit={openForEdit}
            onRemove={setConfirmRemove}
          />

          <RoleList
            title="Custom"
            caption={
              custom.length === 0
                ? 'None yet. A role like “Approver” — viewer everywhere, manager on access requests — takes about a minute.'
                : 'Roles this organisation created.'
            }
            roles={custom}
            features={features}
            canWrite={canWrite}
            onEdit={openForEdit}
            onRemove={setConfirmRemove}
          />
        </CardContent>
      </Card>

      {/* Rendered only while open, so a dialog opened later never comes up
          holding the previous role's values. */}
      <Dialog
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open) {
            setEditing(null);
            setCreating(false);
          }
        }}
      >
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          {editing && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {creating ? 'New role' : `Edit ${editing.name}`}
                </DialogTitle>
                <DialogDescription>
                  {editing.built_in
                    ? 'This is a built-in role. Changes apply to this organisation only, and “Reset” puts the original back.'
                    : 'Set a level for each feature. Everything starts at none.'}
                </DialogDescription>
              </DialogHeader>

              {creating && (
                <div className="space-y-1.5">
                  <Label htmlFor="role-id">Identifier</Label>
                  <Input
                    id="role-id"
                    value={editing.id}
                    onChange={(e) =>
                      setEditing({ ...editing, id: e.target.value.toLowerCase() })
                    }
                    placeholder="approver"
                  />
                  <p className="text-xs text-muted-foreground">
                    Lower case letters, digits, hyphens and underscores. It is stored on every
                    person who holds the role, so it cannot be changed afterwards.
                  </p>
                </div>
              )}

              <RoleBuilder
                role={editing}
                features={features}
                saving={saving}
                onSave={save}
                onCancel={() => setEditing(null)}
              />
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={confirmRemove !== null} onOpenChange={(open) => !open && setConfirmRemove(null)}>
        <DialogContent>
          {confirmRemove && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {confirmRemove.built_in
                    ? `Reset ${confirmRemove.name}?`
                    : `Delete ${confirmRemove.name}?`}
                </DialogTitle>
                <DialogDescription>
                  {confirmRemove.built_in
                    ? 'The original permissions come back. Anybody holding this role keeps it.'
                    : confirmRemove.holders > 0
                      ? `${confirmRemove.holders} ${confirmRemove.holders === 1 ? 'person holds' : 'people hold'} this role. Move them to another role first — deleting it would leave them with no permissions at all.`
                      : 'Nobody holds this role, so nothing changes for anybody.'}
                </DialogDescription>
              </DialogHeader>
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => setConfirmRemove(null)}>
                  Cancel
                </Button>
                <Button
                  variant={confirmRemove.built_in ? 'default' : 'destructive'}
                  disabled={!confirmRemove.built_in && confirmRemove.holders > 0}
                  onClick={() => remove(confirmRemove)}
                >
                  {confirmRemove.built_in ? 'Reset' : 'Delete'}
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function RoleList({
  title,
  caption,
  roles,
  features,
  canWrite,
  onEdit,
  onRemove,
}: {
  title: string;
  caption: string;
  roles: RoleSummary[];
  features: FeatureDefinition[];
  canWrite: boolean;
  onEdit: (role: RoleSummary) => void;
  onRemove: (role: RoleSummary) => void;
}) {
  return (
    <div className="space-y-2">
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        <p className="text-xs text-muted-foreground">{caption}</p>
      </div>

      {roles.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-border/60">
          {roles.map((role, i) => (
            <div
              key={role.id}
              className={`flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between ${
                i > 0 ? 'border-t border-border/60' : ''
              }`}
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{role.name}</span>
                  <Badge variant="outline" className="font-mono text-[10px]">
                    {role.id}
                  </Badge>
                  {role.edited && (
                    <Badge variant="secondary" className="text-[10px]">
                      Edited
                    </Badge>
                  )}
                  {(role.locked?.length ?? 0) > 0 && (
                    <Badge variant="outline" className="gap-1 text-[10px]">
                      <Lock className="h-3 w-3" />
                      Keeps control of roles
                    </Badge>
                  )}
                </div>
                <p className="text-sm text-muted-foreground">{role.description}</p>
                <p className="text-xs text-muted-foreground">
                  {describeRole(role.permissions, features)}
                </p>
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Users className="h-3 w-3" />
                  {role.holders === 1 ? '1 person' : `${role.holders} people`}
                </p>
              </div>

              {canWrite && (
                <div className="flex shrink-0 gap-2">
                  <Button size="sm" variant="outline" onClick={() => onEdit(role)}>
                    Edit
                  </Button>
                  {role.built_in ? (
                    role.edited && (
                      <Button size="sm" variant="ghost" onClick={() => onRemove(role)} title="Reset">
                        <RotateCcw className="h-4 w-4" />
                      </Button>
                    )
                  ) : (
                    <Button size="sm" variant="ghost" onClick={() => onRemove(role)} title="Delete">
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function blankRole(): RoleSummary {
  return {
    id: '',
    name: '',
    description: '',
    built_in: false,
    edited: false,
    permissions: {},
    holders: 0,
  };
}
