import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { LOB } from '../../../../lib/enums';
import { Badge } from '../../../../ui/Badge';
import { Button } from '../../../../ui/Button';
import { ProgressBar } from '../../../../ui/ProgressBar';
import type { HealthCheck, HealthSeverity } from './api';

const LOB_CAP = 5;

const SEVERITY: Record<HealthSeverity, { label: string; tone: 'danger' | 'warn' | 'neutral' }> = {
  CRITICAL: { label: 'Critical', tone: 'danger' },
  WARNING: { label: 'Warning', tone: 'warn' },
  INFO: { label: 'Info', tone: 'neutral' },
};

/** The badge of a check: its severity while it fails, else OK (INFO checks never fail). */
export function CheckBadge({ check }: { check: HealthCheck }) {
  if (check.failing) return <Badge tone={SEVERITY[check.severity].tone}>{SEVERITY[check.severity].label}</Badge>;
  if (check.count > 0) return <Badge>{SEVERITY.INFO.label}</Badge>;
  return <Badge tone="success">OK</Badge>;
}

const count = (n: number) => n.toLocaleString('en-IN');

/** One check: count of total with a bar, and on demand its migrated split, LOB breakdown and sample references. */
export function HealthCheckRow({ check }: { check: HealthCheck }) {
  const [open, setOpen] = useState(false);
  const [allLobs, setAllLobs] = useState(false);
  const lobs = allLobs ? check.byLob : check.byLob.slice(0, LOB_CAP);
  const created = check.count - check.migratedCount;
  const expandable = check.count > 0;
  const panelId = `check-${check.code}`;

  return (
    <li className="py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium">{check.label}</p>
          <p className="text-[13px] text-muted">{check.description}</p>
        </div>
        <CheckBadge check={check} />
      </div>
      <ProgressBar
        className="mt-2"
        label={check.label}
        value={check.count}
        max={Math.max(check.total, 1)}
        tone={check.failing && check.severity === 'CRITICAL' ? 'danger' : check.failing ? 'warn' : 'success'}
        valueText={check.total === 0 ? 'No rows' : `${count(check.count)} of ${count(check.total)} · ${check.percent}%`}
      />
      {expandable && (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((o) => !o)}
          className="mt-2 flex items-center gap-1 text-sm font-medium text-brand hover:underline"
        >
          {open ? 'Hide details' : 'Details'}
          <ChevronDown className={`size-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
        </button>
      )}
      {expandable && open && (
        <div id={panelId} className="mt-3 flex flex-col gap-3 rounded-lg bg-rail/60 p-3 text-sm">
          <p className="text-muted">
            Migrated: {count(check.migratedCount)} of {count(check.migratedTotal)} · App-created: {count(created)} of{' '}
            {count(check.total - check.migratedTotal)}
          </p>
          {check.byLob.length > 0 && (
            <div>
              <p className="mb-1 font-medium">By line of business</p>
              <ul className="flex flex-col gap-1">
                {lobs.map((l) => (
                  <li key={l.lob} className="flex justify-between gap-3">
                    <span className="truncate">{LOB[l.lob] ?? l.lob}</span>
                    <span className="shrink-0 tabular-nums text-muted">{count(l.count)} of {count(l.total)}</span>
                  </li>
                ))}
              </ul>
              {check.byLob.length > LOB_CAP && (
                <Button variant="ghost" className="mt-1 -ml-3" onClick={() => setAllLobs((a) => !a)}>
                  {allLobs ? 'Show fewer' : `Show all ${check.byLob.length}`}
                </Button>
              )}
            </div>
          )}
          <div>
            <p className="mb-1 font-medium">
              Sample{check.samples.length === 1 ? '' : 's'}
              {check.count > check.samples.length && <span className="font-normal text-muted"> · first {check.samples.length} of {count(check.count)}</span>}
            </p>
            <ul aria-label={`${check.label}: samples`} className="flex flex-wrap gap-1.5">
              {check.samples.map((s) => (
                <li key={s.id} title={s.id} className="rounded-md border border-line bg-canvas px-2 py-0.5 font-mono text-[12px]">
                  {s.reference ?? s.id.slice(0, 8)}
                  {s.lob && <span className="font-sans text-muted"> · {LOB[s.lob] ?? s.lob}</span>}
                  {s.migrated && <span className="font-sans text-muted"> · migrated</span>}
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </li>
  );
}
