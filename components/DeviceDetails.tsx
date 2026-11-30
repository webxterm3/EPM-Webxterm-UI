'use client';

import {
  Battery,
  Check,
  Cpu,
  HardDrive,
  HelpCircle,
  Laptop,
  Minus,
  Network,
  ShieldCheck,
  X,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import type { DeviceInfo } from '@/lib/machines-api';

/**
 * What a machine IS: serial number, model, operating system, disk, encryption.
 *
 * Not what it is doing — that is Monitoring — and not what is installed on
 * it, which is Applications. This is the page somebody opens on a support
 * call to read a serial number out loud.
 *
 * Every value can be missing, and a missing one says so. The alternative is
 * worse than useless: a zero disk size reads as a measurement, and an
 * unticked "Encrypted" box reads as "this laptop is not encrypted" when what
 * happened is that nobody could look.
 */
export function DeviceDetails({ info }: { info?: DeviceInfo | null }) {
  if (!info) {
    return (
      <Card className="glass-card">
        <CardContent className="py-10 text-center">
          <Laptop className="mx-auto mb-3 h-8 w-8 text-muted-foreground" />
          <p className="font-medium">This machine has not reported its details yet.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            The agent sends them when it connects and twice a day after that. A machine that has
            been offline since before this feature shipped reports them on its next connection.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Section title="System" icon={Laptop}>
        <Row label="Serial number" value={info.serial_number} copyable />
        <Row label="Device name" value={info.hostname} />
        <Row label="Hardware UUID" value={info.uuid} copyable />
        <Row label="Manufacturer" value={info.manufacturer} />
        <Row label="Model" value={info.model_name} />
        <Row label="Model identifier" value={info.model} />
      </Section>

      <Section title="Operating system" icon={ShieldCheck}>
        <Row label="Operating system" value={info.os_name} />
        <Row label="Version" value={info.os_version} />
        <Row label="Build" value={info.os_build} />
        <Row label="Edition" value={info.os_edition} />
        <Row label="Last read" value={formatWhen(info.collected_at)} />
      </Section>

      <Section title="Processor and memory" icon={Cpu}>
        <Row label="Processor" value={info.processor} />
        <Row label="Architecture" value={info.architecture} />
        <Row label="Cores" value={info.cpu_cores ? String(info.cpu_cores) : undefined} />
        <Row label="Memory" value={formatBytes(info.memory_bytes)} />
      </Section>

      <Section title="Storage" icon={HardDrive}>
        <Row label="Total" value={formatBytes(info.disk_total_bytes)} />
        <Row label="Free" value={formatBytes(info.disk_free_bytes)} />
        <Row label="Used" value={formatUsed(info)} />
      </Section>

      <Section title="Network" icon={Network}>
        <Row label="Wi-Fi MAC" value={info.wifi_mac} copyable />
        <Row label="Ethernet MAC" value={info.ethernet_mac} copyable />
        <Row label="IPv4 address" value={info.ipv4} />
      </Section>

      <Section title="Security" icon={ShieldCheck}>
        <TriStateRow
          label="Disk encryption"
          value={info.disk_encrypted}
          yes="Encrypted"
          no="Not encrypted"
          unknownHint="Reading this needs administrator rights on the machine"
        />
        <TriStateRow
          label="Secure boot"
          value={info.secure_boot}
          yes="On"
          no="Off"
          unknownHint="Not reported by this machine"
        />
        <BatteryRow percent={info.battery_pct} />
      </Section>
    </div>
  );
}

function Section({
  title,
  icon: Icon,
  children,
}: {
  title: string;
  icon: React.ElementType;
  children: React.ReactNode;
}) {
  return (
    <Card className="glass-card">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base font-semibold">
          <Icon className="h-4 w-4 text-primary" />
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-0">{children}</CardContent>
    </Card>
  );
}

function Row({
  label,
  value,
  copyable = false,
}: {
  label: string;
  value?: string;
  copyable?: boolean;
}) {
  const missing = !value;
  return (
    <div className="flex items-start justify-between gap-4 border-b border-border/40 py-2 last:border-0">
      <span className="shrink-0 text-sm text-muted-foreground">{label}</span>
      {missing ? (
        // Said, not left blank. An empty cell reads as a value of nothing;
        // this reads as a question the machine did not answer.
        <span className="flex items-center gap-1.5 text-sm text-muted-foreground/70">
          <Minus className="h-3 w-3" />
          Not available
        </span>
      ) : (
        <span
          className={cn('min-w-0 break-all text-right text-sm font-medium', copyable && 'font-mono')}
        >
          {value}
        </span>
      )}
    </div>
  );
}

/**
 * A yes/no/we-could-not-tell row.
 *
 * The third state is the whole reason this is not a tick box. Reading
 * BitLocker needs administrator rights and a half-decrypted FileVault disk is
 * neither on nor off — in both cases an unticked box would tell somebody
 * their laptop is unencrypted when nobody knows either way. Shown with an
 * icon and a word, never colour alone.
 */
function TriStateRow({
  label,
  value,
  yes,
  no,
  unknownHint,
}: {
  label: string;
  value?: boolean;
  yes: string;
  no: string;
  unknownHint: string;
}) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-border/40 py-2 last:border-0">
      <span className="shrink-0 text-sm text-muted-foreground">{label}</span>
      {value === undefined ? (
        <span className="flex items-center gap-1.5 text-right text-sm text-muted-foreground/70">
          <HelpCircle className="h-3.5 w-3.5 shrink-0" />
          <span>
            Unknown
            <span className="block text-xs">{unknownHint}</span>
          </span>
        </span>
      ) : (
        <span
          className={cn(
            'flex items-center gap-1.5 text-sm font-medium',
            value ? 'text-success' : 'text-destructive',
          )}
        >
          {value ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}
          {value ? yes : no}
        </span>
      )}
    </div>
  );
}

/** A machine with no battery reports none, which is not a flat one. */
function BatteryRow({ percent }: { percent?: number }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-border/40 py-2 last:border-0">
      <span className="shrink-0 text-sm text-muted-foreground">Battery</span>
      {percent === undefined ? (
        <span className="flex items-center gap-1.5 text-sm text-muted-foreground/70">
          <Minus className="h-3 w-3" />
          No battery
        </span>
      ) : (
        <span className="flex items-center gap-1.5 text-sm font-medium">
          <Battery className="h-3.5 w-3.5" />
          {percent}%
        </span>
      )}
    </div>
  );
}

/** Bytes to something a person reads. Undefined stays undefined. */
export function formatBytes(bytes?: number): string | undefined {
  if (!bytes || bytes <= 0) return undefined;
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toFixed(value >= 100 || unit === 0 ? 0 : 1)} ${units[unit]}`;
}

function formatUsed(info: DeviceInfo): string | undefined {
  const { disk_total_bytes: total, disk_free_bytes: free } = info;
  if (!total || free === undefined) return undefined;
  const used = total - free;
  if (used < 0) return undefined;
  return `${formatBytes(used)} (${Math.round((used / total) * 100)}%)`;
}

function formatWhen(iso?: string): string | undefined {
  if (!iso) return undefined;
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return undefined;
  return when.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
