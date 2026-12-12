import { useState } from 'react';
import { problemMessage } from '../../../../lib/api';
import { dateTime } from '../../../../lib/format';
import { Alert } from '../../../../ui/Alert';
import { Badge } from '../../../../ui/Badge';
import { Facts } from '../../../../ui/Facts';
import { Sheet } from '../../../../ui/Sheet';
import { PageSpinner } from '../../../../ui/Spinner';
import { useMasters, type Freshness, type MasterRow } from './api';

export const FRESHNESS: Record<Freshness, { label: string; tone: 'success' | 'warn' | 'danger' }> = {
  FRESH: { label: 'Fresh', tone: 'success' },
  STALE: { label: 'Stale', tone: 'warn' },
  NEVER_SYNCED: { label: 'Never synced', tone: 'danger' },
  FAILING: { label: 'Last sync failed', tone: 'danger' },
};

/** Freshness of the imported masters (the motor master sync's source groups). */
export function MastersView() {
  const masters = useMasters();
  const [selected, setSelected] = useState<MasterRow>();
  const m = masters.data;
  if (masters.isLoading) return <PageSpinner />;
  if (masters.error || !m) return <Alert>{problemMessage(masters.error)}</Alert>;
  const never = m.masters.filter((row) => row.freshness === 'NEVER_SYNCED').length;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted">
        Nightly sync {m.nightlyEnabled ? 'on' : 'off'} · stale after {m.staleAfterDays} days ·{' '}
        {m.lastRun ? `last run ${m.lastRun.status.toLowerCase()} (${m.lastRun.trigger.toLowerCase()}), ${dateTime(m.lastRun.finishedAt ?? m.lastRun.submittedAt)}` : 'never run'}
      </p>
      {never > 0 && <Alert>{never === m.masters.length ? 'The motor masters have never been synced.' : `${never} masters have never been synced.`} Run the sync from Masters (platform).</Alert>}
      <ul aria-label="Masters" className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-canvas">
        {m.masters.map((row) => (
          <li key={row.code}>
            <button type="button" onClick={() => setSelected(row)} className="flex w-full items-center gap-3 px-3 py-3 text-left hover:bg-rail/60">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{row.name}</span>
                <span className="block truncate text-sm text-muted">
                  {row.activeRows.toLocaleString('en-IN')} active · {row.lastSuccessAt ? `synced ${dateTime(row.lastSuccessAt)}` : 'never synced'}
                </span>
              </span>
              <Badge tone={FRESHNESS[row.freshness].tone}><span className="text-xs">{FRESHNESS[row.freshness].label}</span></Badge>
            </button>
          </li>
        ))}
      </ul>
      {m.lastRun?.failureReason && <Alert>Last run: {m.lastRun.failureReason}</Alert>}

      {selected && (
        <Sheet open onClose={() => setSelected(undefined)} title={selected.name} narrow>
          <div className="flex flex-col gap-5">
            <div><Badge tone={FRESHNESS[selected.freshness].tone}>{FRESHNESS[selected.freshness].label}</Badge></div>
            <Facts cols={2} rows={[
              ['Source', selected.source],
              ['Sync group', selected.code],
              ['Active rows', selected.activeRows.toLocaleString('en-IN')],
              ['Last success', selected.lastSuccessAt ? dateTime(selected.lastSuccessAt) : 'Never'],
              ['Last attempt', selected.lastAttemptAt ? dateTime(selected.lastAttemptAt) : 'Never'],
              ['Last result', selected.lastAttemptStatus],
            ]} />
            {selected.lastError && <Alert>{selected.lastError}</Alert>}
          </div>
        </Sheet>
      )}
    </div>
  );
}
