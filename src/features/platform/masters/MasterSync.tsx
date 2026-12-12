import { RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { api, problemMessage } from '../../../lib/api';
import { dateTime } from '../../../lib/format';
import { Alert } from '../../../ui/Alert';
import { Button } from '../../../ui/Button';
import { Badge } from '../../../ui/Badge';
import { activeSync, type useMasterSummary } from './api';
import { masterCount } from './catalog';

type State = ReturnType<typeof useMasterSummary>;
const LABELS = { QUEUED: 'Sync queued', RUNNING: 'Sync in progress', SUCCEEDED: 'Sync completed', PARTIAL: 'Synced with issues', FAILED: 'Sync failed', SKIPPED: 'Sync skipped' };
const GROUPS: Record<string, string> = { CAR: 'Private cars', BIKE: 'Two-wheelers', GCV: 'Goods vehicles', PCV: 'Passenger vehicles', MISC: 'Other vehicles', RTO: 'RTOs', FINANCIER: 'Financiers' };

export function MasterSyncButton({ state }: { state: State }) {
  const running = activeSync(state.summary.data?.latestSync);
  return <Button loading={state.sync.isPending || running} disabled={state.summary.isLoading || !!state.summary.error}
    onClick={() => state.sync.mutate()}><RefreshCw className="size-4" aria-hidden />{running ? 'Syncing masters' : 'Sync masters'}</Button>;
}
export function MasterSyncStatus({ state }: { state: State }) {
  const { summary, sync } = state;
  const run = summary.data?.latestSync;
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string>();
  const skipped = Object.values(run?.results ?? {}).reduce((total, group) => total + (group.skipped ?? 0), 0);
  const download = async () => {
    if (!run || downloading) return;
    setDownloading(true); setDownloadError(undefined);
    try {
      const csv = await api<string>(`/platform/motor-master-syncs/${run.id}/skipped-rows.csv`, { responseType: 'text' });
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url; link.download = `motor-master-sync-${run.id}-skipped.csv`; link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
    } catch (error) { setDownloadError(problemMessage(error)); }
    finally { setDownloading(false); }
  };
  return <div className="mb-5 space-y-3">
    {summary.error && <Alert>{problemMessage(summary.error)} <Button variant="ghost" onClick={() => summary.refetch()}>Try again</Button></Alert>}
    {sync.error && <Alert>{problemMessage(sync.error)} No new sync was confirmed. Check the latest status before trying again.</Alert>}
    {downloadError && <Alert>{downloadError}</Alert>}
    {run ? <div className="border-y border-line py-3">
      <div className="flex flex-wrap items-center justify-between gap-2" role="status" aria-live="polite">
        <span className="flex flex-wrap items-center gap-2 text-sm"><Badge tone={run.status === 'FAILED' || run.status === 'PARTIAL' ? 'warn' : run.status === 'SUCCEEDED' ? 'success' : 'neutral'}>{LABELS[run.status]}</Badge>
          <span className="text-muted">{dateTime(run.finishedAt ?? run.startedAt ?? run.submittedAt)}</span></span>
        {activeSync(run) && <span className="text-sm text-muted">You can leave this page while the sync runs.</span>}
      </div>
      {(run.status === 'FAILED' || run.status === 'PARTIAL') && <p className="mt-2 text-sm text-muted">{run.status === 'PARTIAL' ? 'Valid records were imported. Some source rows or groups need review.' : 'No source group could be imported.'} Previously imported records remain available.</p>}
      {skipped > 0 && <div className="mt-2 flex flex-wrap items-center gap-3"><p className="text-sm text-muted">{masterCount(skipped)} source rows skipped</p><Button variant="ghost" loading={downloading} onClick={download}>Download skipped rows</Button></div>}
      {run.failureReason && <p className="mt-2 text-sm">{run.failureReason}</p>}
      {Object.keys(run.results).length > 0 && <details className="mt-3 text-sm">
        <summary className="cursor-pointer font-medium text-brand">View sync details</summary>
        <ul className="mt-2 divide-y divide-line">{Object.entries(run.results).map(([key, group]) => <li key={key} className="py-2">
          <p className="font-medium">{GROUPS[key] ?? key}</p>
          <p className={group.error ? 'text-danger' : 'text-muted'}>{group.error ?? `${masterCount(group.inserted)} added · ${masterCount(group.updated)} updated · ${masterCount(group.unchanged)} unchanged`}</p>
          {group.warningCount > 0 && <p className="text-muted">{masterCount(group.warningCount)} source warnings</p>}
          {(group.skipped ?? 0) > 0 && <p className="text-muted">{masterCount(group.skipped!)} skipped. Showing {group.rejectedRows?.length ?? 0} examples; the download contains every skipped row.</p>}
          {!!group.rejectedRows?.length && <ul className="mt-1 space-y-1 text-xs text-muted">{group.rejectedRows.map((row, index) => <li key={`${row.kind}-${row.externalCode}-${index}`} className="break-words">{row.externalCode}: {row.reason}</li>)}</ul>}
        </li>)}</ul>
      </details>}
    </div> : !summary.isLoading && !summary.error && <p className="text-sm text-muted">No sync has run yet. Choose Sync masters to import the reference data.</p>}
  </div>;
}
