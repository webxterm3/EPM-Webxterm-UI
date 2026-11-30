'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Loader2, Plus, ShieldCheck, Trash2, FlaskConical, Info, Clock, History,
  AlertTriangle, ShieldAlert,
} from 'lucide-react';

import { Breadcrumb } from '@/components/ui/page-breadcrumb';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { useCan, usePermissions } from '@/contexts/PermissionsContext';
import { F } from '@/lib/permissions';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/components/ui/use-toast';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { policiesAPI, AppPolicy, SimulationResponse } from '@/lib/policies-api';
import {
  remoteAccessPoliciesAPI,
  RemoteAccessPolicy,
  newRemoteAccessPolicy,
  minutesToClock,
  DAY_NAMES,
} from '@/lib/remote-access-policies-api';
import PolicyEditor from '@/components/PolicyEditor';
import PolicySimulation from '@/components/PolicySimulation';
import RemoteAccessPolicyEditor from '@/components/RemoteAccessPolicyEditor';
import { TabHeader, InfoBanner } from '@/components/TabHeader';
import { EnforcementSwitch } from '@/components/EnforcementSwitch';
import EnforcementActivity from '@/components/EnforcementActivity';
import PrivilegePolicies from '@/components/PrivilegePolicies';
import { describeScope } from '@/lib/policy-scope';
// The remote-access policy editor is deliberately not rendered here.
//
// It governs who may take over a machine — scope, time windows, session
// limits — and it was moved out of this page on request. It is NOT dead code:
// components/RemoteAccessPolicies.tsx, lib/remote-access-policies-api.ts and
// the backend routes behind them are all intact, and whatever rules are
// already stored keep being enforced. There is simply no screen that reaches
// them at the moment, so changing one means calling the API directly until a
// page is given to it again.
import { appControlAPI } from '@/lib/appcontrol-api';

const ACTION_STYLES: Record<string, string> = {
  block: 'bg-red-500/15 text-red-400 border-red-500/30',
  elevate: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
  allow: 'bg-green-500/15 text-green-400 border-green-500/30',
  default: 'bg-muted text-muted-foreground border-border',
};

/** Application-control policies: what an operator wants to allow, block or
 *  elevate across the fleet — and, for now, what that would do if it were
 *  turned on. */
export default function PoliciesPage() {
  const can = useCan();
  const { ready } = usePermissions();
  const canApps = can(F.appPolicies);
  const canPrivs = can(F.privPolicies);

  // useSearchParams needs a Suspense boundary to stay statically renderable;
  // the tabs live in PoliciesPageInner below.
  //
  // Refused here as well as hidden in the sidebar: a nav item is a
  // convenience, and this page was reachable by anybody who knew the path.
  //
  // After the hooks, never before them — React matches hooks by call order,
  // so an early return would make this component run a different number of
  // them for different people.
  if (ready && !canApps && !canPrivs) {
    return (
      <div className="space-y-6">
        <Breadcrumb items={[{ label: 'Policies' }]} />
        <Card>
          <CardContent className="py-8 text-center">
            <p className="font-medium">Policies are not part of your role.</p>
            <p className="mt-1 text-sm text-muted-foreground">
              An administrator can grant you access to application or privilege policies.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <Suspense fallback={null}>
      <PoliciesPageInner />
    </Suspense>
  );
}

function PoliciesPageInner() {
  const can = useCan();
  const canApps = can(F.appPolicies);
  const canPrivs = can(F.privPolicies);
  const { token } = useAuth();
  const { toast } = useToast();
  const params = useSearchParams();

  const [policies, setPolicies] = useState<AppPolicy[]>([]);
  const [enforcementEnabled, setEnforcementEnabled] = useState(false);
  // undefined until the first load, so the notice is not shown before the
  // answer is known — a warning that flashes and withdraws reads as a fault.
  const [emailNotifications, setEmailNotifications] = useState<boolean | undefined>(undefined);
  const [savingEnforcement, setSavingEnforcement] = useState(false);
  const [loading, setLoading] = useState(true);

  const [editing, setEditing] = useState<AppPolicy | null>(null);
  const [simulation, setSimulation] = useState<SimulationResponse | null>(null);
  const [simulating, setSimulating] = useState(false);

  // Arriving from "Create policy" on a machine's Applications tab, or from
  // the fleet catalogue. A draft is OPENED, not saved: the scope, the
  // catch-all and the action all still need a human decision, and silently
  // creating a policy from one click in a list is how a fleet-wide outage
  // gets authored by accident.
  //
  // "block" is still read, so a link somebody bookmarked while the button
  // said Block keeps working.
  const [seeded, setSeeded] = useState(false);
  useEffect(() => {
    const name = params.get('app') ?? params.get('block');
    if (seeded || name === null) return;
    setSeeded(true);
    setEditing(
      draftPolicyFor({
        name,
        publisher: params.get('publisher') ?? '',
        agent: params.get('agent') ?? '',
        bundleID: params.get('bundle_id') ?? '',
        path: params.get('path') ?? '',
      }),
    );
  }, [params, seeded]);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    try {
      const res = await policiesAPI.list(token);
      setPolicies(res.policies ?? []);
      setEnforcementEnabled(res.enforcement_enabled);
      setEmailNotifications(res.email_notifications);
    } catch (err) {
      toast({
        title: 'Could not load policies',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [token, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const setEnforcement = async (next: boolean) => {
    if (!token) return;
    setSavingEnforcement(true);
    try {
      const res = await appControlAPI.setEnforcement(token, next);
      setEnforcementEnabled(res.enforcement);
      toast({
        title: next ? 'Enforcement is on' : 'Enforcement is off',
        description: res.message,
      });
      // Reloaded rather than assumed: the server pushes the new mode to every
      // connected machine as part of this call, and the list should reflect
      // what it now reports rather than what we asked for.
      load();
    } catch (err) {
      toast({
        title: 'Could not change enforcement',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'destructive',
      });
    } finally {
      setSavingEnforcement(false);
    }
  };

  const save = async (policy: AppPolicy) => {
    if (!token) return;
    try {
      const saved = policy.id
        ? await policiesAPI.update(token, policy.id, policy)
        : await policiesAPI.create(token, policy);
      toast({ title: policy.id ? 'Policy updated' : 'Policy created' });
      setEditing(null);
      load();
      // Saved is not the same as working, and the gap between the two is where
      // people lose afternoons: a policy scoped to one machine, or a rule with
      // one more condition than its author meant, saves perfectly and then
      // does nothing. The projection already answers "what would this do" —
      // it was just behind a button nobody had a reason to press.
      void reportWhatItWillDo(saved ?? policy);
    } catch (err) {
      toast({
        title: 'Save failed',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'destructive',
      });
    }
  };

  /** Project the saved policy and say so when the answer is "nothing". */
  const reportWhatItWillDo = async (policy: AppPolicy) => {
    if (!token) return;
    try {
      const res = await policiesAPI.simulate(token, policy);
      const s = res.simulation?.summary;
      if (!s) return;

      if (s.machines_affected === 0) {
        toast({
          title: 'Saved — but it affects no machines',
          description:
            s.machines_evaluated === 0
              ? 'No machines have reported their software yet, so there is nothing to match against.'
              : `None of the ${s.machines_evaluated} machines in scope have software this policy matches. ` +
                'Check the "Applies to" section and the rule conditions — every field you fill in must match.',
          variant: 'destructive',
        });
        return;
      }
      if (s.installs_matched === 0) {
        toast({
          title: 'Saved — but no software matches',
          description:
            'The machines are in scope, but no installed application matches these rules. ' +
            'Every field you fill in must match at the same time, so an extra condition narrows the rule.',
          variant: 'destructive',
        });
        return;
      }
      toast({
        title: `Matches ${s.installs_matched} install(s) on ${s.machines_affected} machine(s)`,
        description:
          policy.mode === 'enforce'
            ? 'Open Project impact to see exactly which.'
            : 'This policy is in audit mode, so nothing is blocked. Open Project impact to see what it would do.',
      });
    } catch {
      // The projection is advisory. A policy that saved is saved, and a
      // failure here must not read as a failure to save.
    }
  };

  const remove = async (policy: AppPolicy) => {
    if (!token || !policy.id) return;
    if (!confirm(`Delete “${policy.name}”? This cannot be undone.`)) return;
    try {
      await policiesAPI.remove(token, policy.id);
      toast({ title: 'Policy deleted' });
      load();
    } catch (err) {
      toast({
        title: 'Delete failed',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'destructive',
      });
    }
  };

  const simulate = async (policy: AppPolicy) => {
    if (!token) return;
    setSimulating(true);
    setSimulation(null);
    try {
      setSimulation(await policiesAPI.simulate(token, policy));
    } catch (err) {
      toast({
        title: 'Simulation failed',
        description: err instanceof Error ? err.message : 'Error',
        variant: 'destructive',
      });
    } finally {
      setSimulating(false);
    }
  };

  return (
    <div className="space-y-6">
      <Breadcrumb items={[{ label: 'Policies' }]} />

      <div>
        <h1 className="text-2xl font-semibold">Policies</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          What software may run, and who may connect to your machines.
        </p>
      </div>

      <Tabs defaultValue={canApps ? 'applications' : 'privileges'}>
        <TabsList className="mb-6">
          {/* Each tab is its own feature. This page had NO role gating at all
              — the sidebar hid the link and the URL worked for anybody who
              typed it. */}
          {canApps && (
            <TabsTrigger value="applications" className="gap-2">
              <ShieldCheck className="h-4 w-4" />
              Applications
            </TabsTrigger>
          )}
          {canPrivs && (
            <TabsTrigger value="privileges" className="gap-2">
              <ShieldAlert className="h-4 w-4" />
              Privileges
            </TabsTrigger>
          )}
          {canApps && (
            <TabsTrigger value="activity" className="gap-2">
              <History className="h-4 w-4" />
              Activity
            </TabsTrigger>
          )}
        </TabsList>

        <TabsContent value="applications" className="space-y-6">
          <TabHeader
            description="What software may run on your machines. Rules are evaluated top to bottom and the first match decides."
            action={
              <Button onClick={() => setEditing(newPolicy())} className="gap-2">
                <Plus className="h-4 w-4" />
                New policy
              </Button>
            }
          />

          {/* The most important control on this page, and above the list
              rather than inside a policy: whether any of this acts on
              somebody's machine is one decision for the whole organisation. */}
          <EnforcementSwitch
            enabled={enforcementEnabled}
            saving={savingEnforcement}
            onChange={setEnforcement}
          />

          {/* Said here because this is the screen where the rules that trigger
              the alerts are written. Without it, an administrator who adds an
              elevate rule and waits for the mail that never comes cannot tell
              a quiet fleet from a server with no mail configured. */}
          {emailNotifications === false && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-600 dark:text-amber-400">
              <span className="font-medium">Email alerts are not being sent.</span>{' '}
              This server has no SMTP configured, so nothing is mailed when an application
              is granted administrator rights, when a rule cannot be honoured, or when a
              remote session starts. Everything is still recorded here and in the activity
              below.
            </div>
          )}

          {editing ? (
            <PolicyEditor
          policy={editing}
          onCancel={() => {
            setEditing(null);
            setSimulation(null);
          }}
          onSave={save}
          onSimulate={simulate}
          simulating={simulating}
            />
          ) : loading ? (
            <div className="flex items-center gap-2 py-8 text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading…
            </div>
          ) : policies.length === 0 ? (
            <Card className="glass-card">
          <CardContent className="py-12 text-center">
            <ShieldCheck className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
            <p className="font-medium">No policies yet.</p>
            <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
              A policy is an ordered list of rules. The first rule that matches an application
              decides what happens to it, so put your exceptions above your broad rules.
            </p>
          </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
          {policies.map(policy => (
            <Card key={policy.id} className="glass-card">
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-base">
                      {policy.name}
                      {!policy.enabled && (
                        <Badge variant="outline" className="text-[10px]">
                          disabled
                        </Badge>
                      )}
                      {/* Whether this policy is actually doing anything depends on
                          TWO switches — its own mode and the organisation-wide
                          Enforcement switch — and an operator who has set one but
                          not the other had no way to tell. A policy that looks
                          saved and does nothing is the worst state this page can
                          be in, so the answer is on the card itself. */}
                      <PolicyModeBadge policy={policy} enforcementEnabled={enforcementEnabled} />
                    </CardTitle>
                    <CardDescription className="mt-1">
                      {describeScope(policy)} · {policy.rules?.length ?? 0} rule
                      {(policy.rules?.length ?? 0) === 1 ? '' : 's'} · defaults to{' '}
                      {policy.default_action}
                    </CardDescription>
                    <ReachWarning policy={policy} />
                  </div>
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" onClick={() => simulate(policy)} className="gap-1.5">
                      <FlaskConical className="h-3.5 w-3.5" />
                      Project impact
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => setEditing(policy)}>
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => remove(policy)}
                      aria-label={`Delete ${policy.name}`}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  </div>
                </div>
              </CardHeader>

              {(policy.rules?.length ?? 0) > 0 && (
                <CardContent className="pt-0">
                  <ol className="space-y-1.5">
                    {policy.rules.map((rule, i) => (
                      <li key={rule.id} className="flex items-center gap-3 text-sm">
                        {/* Numbered, because first-match-wins is only
                            predictable if the order is visible. */}
                        <span className="w-5 shrink-0 text-right text-xs text-muted-foreground">
                          {i + 1}
                        </span>
                        <Badge
                          variant="outline"
                          className={`w-16 justify-center text-[10px] ${ACTION_STYLES[rule.action] ?? ''}`}
                        >
                          {rule.action}
                        </Badge>
                        <span className={rule.enabled ? '' : 'text-muted-foreground line-through'}>
                          {rule.name}
                        </span>
                      </li>
                    ))}
                  </ol>
                </CardContent>
              )}
            </Card>
          ))}
            </div>
          )}

          {simulating && (
            <div className="flex items-center gap-2 py-4 text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Projecting across your fleet…
            </div>
          )}
          {simulation && !simulating && (
            <PolicySimulation result={simulation} onClose={() => setSimulation(null)} />
          )}
        </TabsContent>

        {/* Least privilege: who may hold local administrator rights. The

            control the rest of this page depends on — an administrator can

            undo anything application control enforces on their machine. */}

        <TabsContent value="privileges" className="space-y-6">

          <PrivilegePolicies />

        </TabsContent>


        <TabsContent value="activity" className="space-y-6">
          <TabHeader description="What your machines actually did: software closed, launches prevented, applications restored. Decisions are made on the endpoint, so this is the only record of them." />
          <EnforcementActivity />
        </TabsContent>
      </Tabs>
    </div>
  );
}

/** Says when a policy reaches no machine at all.
 *
 *  This is the quietest way an application-control policy can fail. A
 *  machine-scoped policy names AGENT IDs, and an agent ID belongs to one
 *  ENROLMENT rather than to a Mac — re-enrol the machine and the policy
 *  goes on naming an id nothing answers to.
 *
 *  Nothing errors. The resolver correctly finds no policy for the machine,
 *  the endpoint correctly reports that no rule covers the software, and the
 *  approval route correctly offers to ask. Meanwhile this page shows the
 *  policy enabled and enforcing. The only symptom anybody sees is software
 *  they believe they blocked asking to be approved — which reads as the
 *  product being broken rather than as a policy pointing at nothing.
 */
function ReachWarning({ policy }: { policy: AppPolicy }) {
  // Absent means the server could not work it out, which is NOT zero. A
  // database hiccup must not put this warning on every policy on the page.
  if (policy.machines_in_scope === undefined) return null;
  if (policy.machines_in_scope > 0) return null;

  const machineScoped = policy.scope?.kind === 'machine';

  return (
    <div className="mt-2 flex items-start gap-2 rounded-md border border-yellow-500/25 bg-yellow-500/10 p-2 text-xs text-yellow-700 dark:text-yellow-300">
      <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
      <span>
        <strong>This policy reaches no machine.</strong>{' '}
        {machineScoped
          ? 'It names a machine that is no longer enrolled — re-enrolling gives a machine a new identity, and the policy still names the old one. Edit the scope and pick the machine again.'
          : 'No machine currently matches its scope.'}{' '}
        Until then it is saved and has no effect.
      </span>
    </div>
  );
}

/** What this policy is actually doing, right now, on the fleet.
 *
 *  Three states, not two. A policy set to enforce while the organisation-wide
 *  switch is off is neither enforcing nor merely auditing — it is waiting, and
 *  saying "audit" there would be a lie that costs somebody an afternoon. */
function PolicyModeBadge({
  policy,
  enforcementEnabled,
}: {
  policy: AppPolicy;
  enforcementEnabled: boolean;
}) {
  if (policy.mode !== 'enforce') {
    return (
      <Badge variant="outline" className="text-[10px] text-muted-foreground">
        audit only — nothing is blocked
      </Badge>
    );
  }
  if (!enforcementEnabled) {
    return (
      <Badge variant="outline" className="border-amber-500/50 text-[10px] text-amber-500">
        waiting — turn on Enforcement above
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="border-red-500/50 text-[10px] text-red-500">
      enforcing
    </Badge>
  );
}

/** A one-rule policy, pre-filled from an installed application.
 *
 *  Named after the APPLICATION, not after what the rule does. The rule opens
 *  set to block, because that is what somebody reaching for this from a list
 *  of installed software almost always wants — but it is a dropdown, and an
 *  operator may well change it. Baking the verdict into the policy name, as
 *  this once did, meant changing the action left a policy called "Block
 *  Slack" that allowed Slack, and the list page is where people read what
 *  their policies do.
 *
 *  Bundle ID is only set for a macOS application. Populated criteria are
 *  ANDed, so carrying an empty bundle ID onto a Windows app would produce a
 *  rule that matches nothing — the easiest way to author a rule that
 *  silently does nothing at all.
 */
function draftPolicyFor(app: {
  name: string;
  publisher: string;
  agent: string;
  bundleID: string;
  path: string;
}): AppPolicy {
  // What the machine actually reports, written into the description.
  //
  // People ask where the path went, and the honest answer is that it is a
  // terrible condition and a useful fact. A path is where ONE machine happens
  // to keep ONE application; matching on it narrows the rule to that machine.
  // But not showing it at all left somebody guessing at the exact strings the
  // other fields are being matched against, which is its own way to write a
  // rule that silently matches nothing.
  const reported = [
    `name "${app.name}"`,
    app.publisher && `publisher "${app.publisher}"`,
    app.bundleID && `bundle id "${app.bundleID}"`,
    app.path && `path "${app.path}"`,
  ]
    .filter(Boolean)
    .join(', ');

  return {
    name: app.name,
    description:
      `Created from ${app.agent ? `the Applications tab of ${app.agent}` : 'the application catalogue'}.\n` +
      `Reported as: ${reported}.\n` +
      `The rule starts set to BLOCK — change the action if you meant to allow it.\n` +
      `The path is shown for reference only; matching on it would tie this rule ` +
      `to one machine's layout.`,
    enabled: true,
    // Scoped to the one machine it was raised from. Widening it to the whole
    // fleet is a deliberate edit, never the default.
    scope: app.agent ? { kind: 'machine', agent_ids: [app.agent] } : { kind: 'tenant' },
    mode: 'audit',
    priority: 0,
    // Allow, not block: this policy is about ONE application. A catch-all
    // block would quietly turn it into an allow-list covering everything
    // else on the machine.
    default_action: 'allow',
    rules: [
      {
        id: `r-${Date.now()}`,
        name: app.name,
        enabled: true,
        action: 'block',
        match: {
          app_name: { op: 'equals', values: [app.name] },
          publisher: { op: 'equals', values: app.publisher ? [app.publisher] : [] },
          file_path: { op: 'contains', values: [] },
          bundle_id: { op: 'equals', values: app.bundleID ? [app.bundleID] : [] },
        },
      },
    ],
  };
}

function newPolicy(): AppPolicy {
  return {
    name: '',
    enabled: true,
    scope: { kind: 'tenant' },
    mode: 'audit',
    priority: 0,
    default_action: 'allow',
    rules: [],
  };
}

/** Remote-access policies: who may connect to which machines, by what means,
 *  when, and under what conditions. */
