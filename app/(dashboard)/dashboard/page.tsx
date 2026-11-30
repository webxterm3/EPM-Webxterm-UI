'use client';

import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Inbox,
  Monitor,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  UserCog,
  WifiOff,
} from 'lucide-react';
import { Breadcrumb } from '@/components/ui/page-breadcrumb';
import { StatCard } from '@/components/ui/StatCard';
import { PageHeader } from '@/components/layout/PageHeader';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { useCan } from '@/contexts/PermissionsContext';
import { F } from '@/lib/permissions';
import { ViewerNotice } from '@/components/ViewerNotice';
import { dashboardApi, DashboardStats, RecentMachine, RecentActivity } from '@/lib/dashboard-api';
import { accountsAPI } from '@/lib/accounts-api';
import { accessRequestsAPI, AccessRequest } from '@/lib/access-requests-api';
import { appControlAPI, EnforcementEvent } from '@/lib/appcontrol-api';
import { useCountUp } from '@/hooks/use-count-up';
import { cn } from '@/lib/utils';

/**
 * The dashboard answers the questions this product exists to answer.
 *
 * It used to lead with average CPU, average memory and a session count, under
 * a heading that said "Privilege activity across your managed endpoints" — a
 * promise the page did not keep. Those are the numbers a server-monitoring
 * tool shows, and they are the same on a machine where everybody is a local
 * administrator and on one where nobody is.
 *
 * What this product is for is the second thing, so that is what the page
 * leads with: how many people hold administrator rights, whether enforcement
 * is actually on, what is waiting for somebody to decide, and which machines
 * have stopped reporting. Those four are also the four that go quietly wrong.
 *
 * The Quick Actions row is gone. Every link in it was already in the sidebar,
 * two of them left the product entirely, and it occupied the space at the
 * bottom of the page where something true could have been.
 */

/** What an administrator's dashboard needs that an ordinary user's does not. */
interface AdminView {
  /** Accounts across the fleet that hold local administrator rights. */
  adminAccounts: number | null;
  /** How many of those policy could actually act on: root, the Windows
   *  built-ins and directory accounts are administrators this product will
   *  not demote, and the gap between the two is what an operator needs before
   *  planning anything. */
  demotable: number | null;
  pending: AccessRequest[];
  /** Null when the setting could not be read — which is NOT the same as
   *  enforcement being off, and must not be drawn as if it were. */
  enforcing: boolean | null;
}

export default function DashboardPage() {
  const { user } = useAuth();
  const can = useCan();

  // Which dashboard somebody gets, by what they can actually see rather than
  // by what their role is called. An "Approver" holding the approval queue
  // gets the administrator's view of it, which is the view that has the queue
  // on it.
  const isAdmin = can(F.accounts) && (can(F.approveRequests) || can(F.appPolicies));

  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [recentMachines, setRecentMachines] = useState<RecentMachine[]>([]);
  const [recentActivities, setRecentActivities] = useState<RecentActivity[]>([]);
  const [admin, setAdmin] = useState<AdminView>({
    adminAccounts: null,
    demotable: null,
    pending: [],
    enforcing: null,
  });
  const [events, setEvents] = useState<EnforcementEvent[]>([]);
  const [myRequests, setMyRequests] = useState<AccessRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshedAt, setRefreshedAt] = useState<Date | null>(null);

  const load = useCallback(async () => {
    if (typeof window === 'undefined') {
      setLoading(false);
      return;
    }
    const token = localStorage.getItem('vsay-token');
    if (!token) {
      setLoading(false);
      return;
    }

    // Every section settles on its own.
    //
    // Several of these endpoints are admin-only, and an ordinary user calling
    // one gets a 403. With Promise.all that one rejection emptied the whole
    // page, so a user whose machines were fine saw a dashboard with nothing
    // on it. A section that cannot be read says so; it does not take the rest
    // of the page with it.
    const settled = await Promise.allSettled([
      dashboardApi.getStats(token),
      dashboardApi.getRecentMachines(token),
      dashboardApi.getRecentActivity(token),
      isAdmin ? accountsAPI.fleet(token, { adminsOnly: true, limit: 1 }) : Promise.reject(),
      isAdmin ? accountsAPI.fleet(token, { demotableOnly: true, limit: 1 }) : Promise.reject(),
      isAdmin ? accessRequestsAPI.list(token, { status: 'pending', limit: 5 }) : Promise.reject(),
      isAdmin ? appControlAPI.getSettings(token) : Promise.reject(),
      !isAdmin ? accessRequestsAPI.getMy(token) : Promise.reject(),
      // What the product itself did — blocked something, moved it aside,
      // granted an elevation, refused a policy.
      //
      // The old "recent activity" read the command log, and the command log
      // only ever receives TERMINAL commands. On an EPM deployment, where the
      // point is that people do not get terminals, that list is empty by
      // construction and stays empty however long the product runs.
      isAdmin ? appControlAPI.events(token, { limit: 6 }) : Promise.reject(),
    ]);

    const value = <T,>(r: PromiseSettledResult<T>): T | null =>
      r.status === 'fulfilled' ? r.value : null;

    setStats(value(settled[0] as PromiseSettledResult<DashboardStats>));
    setRecentMachines(value(settled[1] as PromiseSettledResult<{ machines: RecentMachine[] }>)?.machines ?? []);
    setRecentActivities(
      value(settled[2] as PromiseSettledResult<{ activities: RecentActivity[] }>)?.activities ?? [],
    );

    const admins = value(settled[3] as PromiseSettledResult<{ total: number }>);
    const demotable = value(settled[4] as PromiseSettledResult<{ total: number }>);
    const pending = value(settled[5] as PromiseSettledResult<{ requests: AccessRequest[] }>);
    const settings = value(settled[6] as PromiseSettledResult<{ enforcement: boolean }>);
    setAdmin({
      adminAccounts: admins ? admins.total : null,
      demotable: demotable ? demotable.total : null,
      pending: pending?.requests ?? [],
      enforcing: settings ? settings.enforcement : null,
    });

    const mine = value(settled[7] as PromiseSettledResult<{ requests: AccessRequest[] }>);
    setMyRequests(mine?.requests ?? []);

    const evts = value(settled[8] as PromiseSettledResult<{ events: EnforcementEvent[] }>);
    setEvents(evts?.events ?? []);

    setRefreshedAt(new Date());
    setLoading(false);
  }, [isAdmin]);

  useEffect(() => {
    load();
    const interval = setInterval(load, 30000);
    return () => clearInterval(interval);
  }, [load]);

  if (loading) {
    return (
      <div className="space-y-6">
        <Breadcrumb items={[{ label: 'Dashboard' }]} />
        {/* Shaped like the page that is coming, so nothing jumps when it
            arrives. A generic block is a second layout the reader has to
            watch being replaced. */}
        <div className="h-16 w-72 animate-pulse rounded-lg bg-muted/50" />
        <div className="h-40 animate-pulse rounded-xl bg-muted/50" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-32 animate-pulse rounded-xl bg-muted/50"
              style={{ animationDelay: `${i * 80}ms` }}
            />
          ))}
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="h-80 animate-pulse rounded-xl bg-muted/50" />
          <div className="h-80 animate-pulse rounded-xl bg-muted/50" />
        </div>
      </div>
    );
  }

  const notReporting = stats?.inactive_machines ?? 0;

  return (
    <div className="space-y-6">
      <Breadcrumb items={[{ label: 'Dashboard' }]} />

      <PageHeader
        title={greeting(user?.first_name || user?.username)}
        description={
          isAdmin
            ? 'Who holds administrator rights, what is waiting on you, and what has stopped reporting.'
            : 'Your machines and your access requests.'
        }
        action={
          <div className="flex items-center gap-3">
            {/* Said out loud because the page refreshes itself every thirty
                seconds. Without this a figure changes under somebody who is
                reading it and there is nothing to explain why. */}
            {refreshedAt && (
              <span className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:inline-flex">
                <span className="h-1.5 w-1.5 rounded-full bg-success animate-pulse" />
                Live
              </span>
            )}
            <Button asChild variant="outline">
              <Link href="/machines">
                <Monitor className="mr-2 h-4 w-4" />
                View machines
              </Link>
            </Button>
          </div>
        }
      />

      <ViewerNotice what="everything here" />

      {isAdmin ? (
        <AdminDashboard admin={admin} stats={stats} notReporting={notReporting} />
      ) : (
        <MemberDashboard
          machines={recentMachines}
          requests={myRequests}
          notReporting={notReporting}
          total={stats?.total_machines ?? 0}
        />
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Enter delay={320}>
          <MachineList machines={recentMachines} />
        </Enter>
        <Enter delay={380}>
          {isAdmin ? (
            <EnforcementList events={events} />
          ) : (
            <ActivityList activities={recentActivities} />
          )}
        </Enter>
      </div>
    </div>
  );
}

/* ── Motion ─────────────────────────────────────────────────────────────── */

/**
 * One card's entrance, offset from the one before it.
 *
 * A wrapper rather than a className on each card because the delay belongs to
 * the position in the row, not to the card: a tile moved somewhere else keeps
 * the timing of where it used to be otherwise, and the stagger drifts out of
 * order every time somebody reorders the row.
 *
 * prefers-reduced-motion is handled in globals.css, where the animation is
 * switched off for everything at once — a per-component check would be one
 * more place to forget.
 */
function Enter({ delay = 0, children }: { delay?: number; children: React.ReactNode }) {
  return (
    <div className="animate-enter" style={{ animationDelay: `${delay}ms` }}>
      {children}
    </div>
  );
}

/* ── Administrator ──────────────────────────────────────────────────────── */

function AdminDashboard({
  admin,
  stats,
  notReporting,
}: {
  admin: AdminView;
  stats: DashboardStats | null;
  notReporting: number;
}) {
  const total = stats?.total_machines ?? 0;
  const admins = useCountUp(admin.adminAccounts);

  return (
    <>
      {/* The one number the page leads with, and the only one at this size.
          It is what this product is for: every other control here is
          advisory while somebody is a local administrator, because an
          administrator can undo it. */}
      <Card className="glass-card animate-enter relative overflow-hidden">
        {/* A wash rather than a filled panel. The figure has to stay the
            loudest thing in the card, and a saturated background would make
            the decoration louder than the number it exists to frame. */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-gradient-to-br from-primary/[0.07] via-transparent to-transparent"
        />
        <CardContent className="relative flex flex-col gap-5 py-7 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <UserCog className="h-4 w-4 text-primary" />
              <p className="text-sm font-medium text-muted-foreground">
                Accounts holding local administrator rights
              </p>
            </div>
            <p className="mt-2 text-6xl font-semibold leading-none tracking-tight">
              {admins === null ? '—' : admins.toLocaleString()}
            </p>
            <p className="mt-3 max-w-xl text-sm text-muted-foreground">
              {admin.adminAccounts === null
                ? 'This could not be read. The number is not zero — it is unknown.'
                : admin.demotable === null
                  ? `across ${total} managed machine${total === 1 ? '' : 's'}`
                  : `${admin.demotable} of them can be removed by policy — the rest are ` +
                    'built-in or directory accounts this product will not demote'}
            </p>
          </div>
          <Button asChild variant="outline" className="shrink-0 group">
            <Link href="/machines">
              Review accounts
              <ArrowUpRight className="ml-1 h-4 w-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
            </Link>
          </Button>
        </CardContent>
      </Card>

      {/* Staggered by 60ms. Enough that the row arrives as four things
          rather than one block, short enough that nobody waits for it: the
          last tile is on screen within a quarter of a second. */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Enter delay={60}>
          <StatCard
            title="Machines managed"
            value={total}
            change={`${total - notReporting} reporting`}
            icon={Monitor}
          />
        </Enter>

        {/* Status reads from an icon and a label as well as a colour: the
            colour alone is not enough for everybody, and "7" in red means
            nothing to somebody who cannot see that it is red. */}
        <Enter delay={120}>
          <StatCard
            title="Not reporting"
            value={notReporting}
            change={notReporting === 0 ? 'All machines reporting' : 'Unmanaged until they return'}
            changeType={notReporting === 0 ? 'positive' : 'negative'}
            icon={notReporting === 0 ? CheckCircle2 : WifiOff}
            iconColor={notReporting === 0 ? 'text-success' : 'text-destructive'}
          />
        </Enter>

        <Enter delay={180}>
          <StatCard
            title="Waiting on you"
            value={admin.pending.length}
            change={admin.pending.length === 0 ? 'Nothing to decide' : 'Access requests to approve'}
            changeType={admin.pending.length === 0 ? 'positive' : 'neutral'}
            icon={Inbox}
          />
        </Enter>

        {/* The quiet one. A policy in audit mode is written, saved, shown as
            active, and doing nothing at all — and nothing else on this page
            would reveal that. */}
        <Enter delay={240}>
          <StatCard
            title="Enforcement"
            value={admin.enforcing === null ? 'Unknown' : admin.enforcing ? 'On' : 'Audit only'}
            change={
              admin.enforcing === null
                ? 'Could not be read'
                : admin.enforcing
                  ? 'Policies act on endpoints'
                  : 'Policies are recorded, not applied'
            }
            changeType={admin.enforcing ? 'positive' : 'negative'}
            icon={admin.enforcing ? ShieldCheck : ShieldAlert}
            iconColor={admin.enforcing ? 'text-success' : 'text-destructive'}
          />
        </Enter>
      </div>

      {admin.pending.length > 0 && (
        <Enter delay={300}>
          <PendingRequests requests={admin.pending} />
        </Enter>
      )}
    </>
  );
}

function PendingRequests({ requests }: { requests: AccessRequest[] }) {
  return (
    <Card className="glass-card">
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-lg font-semibold">Waiting for your decision</CardTitle>
        <Button variant="ghost" size="sm" asChild>
          <Link href="/remote-access" className="text-primary">
            View all <ArrowUpRight className="ml-1 h-4 w-4" />
          </Link>
        </Button>
      </CardHeader>
      <CardContent className="space-y-2">
        {requests.map((r) => (
          <Link
            key={r.id}
            href="/remote-access"
            className="flex items-start justify-between gap-4 rounded-lg bg-muted/50 p-3 transition-all duration-200 hover:translate-x-0.5 hover:bg-muted"
          >
            <div className="min-w-0">
              <p className="truncate font-medium">{r.title || describeAsk(r)}</p>
              <p className="mt-0.5 truncate text-sm text-muted-foreground">
                {r.requester_username} · {r.machine_name}
              </p>
            </div>
            <span className="whitespace-nowrap text-xs text-muted-foreground">
              {timeAgo(r.requested_at)}
            </span>
          </Link>
        ))}
      </CardContent>
    </Card>
  );
}

/* ── Member (user and viewer) ───────────────────────────────────────────── */

function MemberDashboard({
  machines,
  requests,
  notReporting,
  total,
}: {
  machines: RecentMachine[];
  requests: AccessRequest[];
  notReporting: number;
  total: number;
}) {
  const open = requests.filter((r) => r.status === 'pending').length;
  const approved = requests.filter((r) => r.status === 'approved').length;

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <Enter delay={60}>
      <StatCard
        title="Your machines"
        value={total || machines.length}
        change={`${(total || machines.length) - notReporting} reporting`}
        icon={Monitor}
      />
      </Enter>
      <Enter delay={120}>
      <StatCard
        title="Requests awaiting a decision"
        value={open}
        change={open === 0 ? 'Nothing outstanding' : 'With an approver'}
        changeType={open === 0 ? 'positive' : 'neutral'}
        icon={Clock}
      />
      </Enter>
      <Enter delay={180}>
      <StatCard
        title="Access you currently hold"
        value={approved}
        change={approved === 0 ? 'None granted' : 'Expires on its own'}
        icon={UserCog}
      />
      </Enter>
    </div>
  );
}

/* ── Shared lists ───────────────────────────────────────────────────────── */

function MachineList({ machines }: { machines: RecentMachine[] }) {
  return (
    <Card className="glass-card">
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-lg font-semibold">Machines</CardTitle>
        <Button variant="ghost" size="sm" asChild>
          <Link href="/machines" className="text-primary">
            View all <ArrowUpRight className="ml-1 h-4 w-4" />
          </Link>
        </Button>
      </CardHeader>
      <CardContent className="space-y-2">
        {machines.length === 0 ? (
          <Empty>No machines are enrolled yet.</Empty>
        ) : (
          machines.map((m) => {
            const online = m.status === 'online';
            return (
              <Link
                key={m.id}
                href={`/machines/details/${m.agent_id}`}
                className="flex items-center justify-between rounded-lg bg-muted/50 p-3 transition-all duration-200 hover:translate-x-0.5 hover:bg-muted"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                    <Terminal className="h-5 w-5 text-primary" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate font-medium">{m.name}</p>
                    <p className="truncate text-sm text-muted-foreground">{m.os}</p>
                  </div>
                </div>
                {/* The word, not only the dot. A coloured dot on its own is
                    the state this list is most often read for. */}
                <div className="flex shrink-0 items-center gap-3">
                  <span className="hidden text-sm text-muted-foreground sm:block">
                    {timeAgo(m.last_active)}
                  </span>
                  <span
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium',
                      online
                        ? 'bg-success/10 text-success'
                        : 'bg-destructive/10 text-destructive',
                    )}
                  >
                    <span
                      className={cn(
                        'h-1.5 w-1.5 rounded-full',
                        online ? 'bg-success animate-pulse' : 'bg-destructive',
                      )}
                    />
                    {online ? 'Online' : 'Offline'}
                  </span>
                </div>
              </Link>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}

function ActivityList({ activities }: { activities: RecentActivity[] }) {
  return (
    <Card className="glass-card">
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-lg font-semibold">Recent activity</CardTitle>
        <Activity className="h-5 w-5 text-muted-foreground" />
      </CardHeader>
      <CardContent className="space-y-2">
        {activities.length === 0 ? (
          <Empty>Nothing has run on these machines yet.</Empty>
        ) : (
          activities.slice(0, 6).map((a) => (
            <div key={a.id} className="flex items-start gap-3 rounded-lg p-3 hover:bg-muted/50">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{a.command || 'Unknown command'}</p>
                <div className="mt-1 flex items-center gap-2">
                  <span className="truncate text-xs text-muted-foreground">{a.machine_name}</span>
                  <span className="text-xs text-muted-foreground">·</span>
                  <span
                    className={`text-xs font-medium ${a.success ? 'text-success' : 'text-destructive'}`}
                  >
                    {a.success ? 'Succeeded' : 'Failed'}
                  </span>
                </div>
              </div>
              <span className="whitespace-nowrap text-xs text-muted-foreground">
                {timeAgo(a.timestamp)}
              </span>
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}

/**
 * What the product did, rather than what somebody typed.
 *
 * This replaces the command log on an administrator's dashboard. The command
 * log records terminal commands and nothing else, so on an estate managed the
 * way this product intends — where people do not get terminals — it is empty
 * and will remain empty. These events are the product working: an application
 * stopped from launching, one moved aside, an elevation granted, a policy the
 * agent refused because applying it would have broken the machine.
 */
function EnforcementList({ events }: { events: EnforcementEvent[] }) {
  return (
    <Card className="glass-card">
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-lg font-semibold">What the agents did</CardTitle>
        <Button variant="ghost" size="sm" asChild>
          <Link href="/policies" className="text-primary">
            View all <ArrowUpRight className="ml-1 h-4 w-4" />
          </Link>
        </Button>
      </CardHeader>
      <CardContent className="space-y-2">
        {events.length === 0 ? (
          <Empty>
            No agent has blocked, moved or elevated anything yet. With enforcement off, that is
            expected — policies are recorded and not applied.
          </Empty>
        ) : (
          events.slice(0, 6).map((e) => {
            const failed = e.outcome === 'failed';
            return (
              <div key={e.id} className="flex items-start gap-3 rounded-lg p-3 hover:bg-muted/50">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {describeMechanism(e.mechanism)}
                    {e.app_name ? ` · ${e.app_name}` : ''}
                  </p>
                  <div className="mt-1 flex items-center gap-2">
                    <span className="truncate text-xs text-muted-foreground">
                      {e.machine_name || e.agent_id}
                    </span>
                    <span className="text-xs text-muted-foreground">·</span>
                    {/* The word, not the colour. "failed" in red says nothing
                        to somebody who cannot see that it is red, and this is
                        the field the row is read for. */}
                    <span
                      className={cn(
                        'text-xs font-medium',
                        failed ? 'text-destructive' : 'text-muted-foreground',
                      )}
                    >
                      {e.outcome === 'applied' ? 'Applied' : failed ? 'Failed' : 'Skipped'}
                    </span>
                  </div>
                </div>
                <span className="whitespace-nowrap text-xs text-muted-foreground">
                  {timeAgo(e.at)}
                </span>
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}

/** Plain English for what an agent did. */
function describeMechanism(mechanism: string): string {
  switch (mechanism) {
    case 'launch-lock':
      return 'Stopped from launching';
    case 'launch-unlock':
      return 'Allowed to launch again';
    case 'terminate':
      return 'Closed while running';
    case 'quarantine':
      return 'Moved aside';
    case 'restore':
      return 'Put back';
    case 'elevate':
      return 'Elevation granted';
    case 'elevate-revoked':
      return 'Elevation ended';
    case 'elevate-launch':
      return 'Launched elevated';
    case 'refused':
      return 'Policy refused by the agent';
    default:
      return mechanism;
  }
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="py-6 text-center text-sm text-muted-foreground">{children}</p>;
}

/* ── Helpers ────────────────────────────────────────────────────────────── */

function greeting(name?: string): string {
  return name ? `Welcome back, ${name}` : 'Dashboard';
}

/** What a request is asking for, when nobody typed a title. */
function describeAsk(r: AccessRequest): string {
  if (r.asks?.admin_access) return 'Administrator rights';
  if (r.asks?.app_install) return 'Permission to install software';
  if (r.asks?.remote_support) return 'Remote support';
  switch (r.access_type) {
    case 'admin_access':
      return 'Administrator rights';
    case 'application_installation':
      return 'Permission to install software';
    case 'remote_support':
      return 'Remote support';
    default:
      return 'Access request';
  }
}

function timeAgo(timestamp?: string): string {
  if (!timestamp) return '';
  const then = new Date(timestamp).getTime();
  if (Number.isNaN(then)) return '';
  const seconds = (Date.now() - then) / 1000;
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}
