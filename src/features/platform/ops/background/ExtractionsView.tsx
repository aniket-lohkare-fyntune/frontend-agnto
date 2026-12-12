import { ScanText, X } from 'lucide-react';
import { useState } from 'react';
import { problemMessage } from '../../../../lib/api';
import { LOB, type Lob } from '../../../../lib/enums';
import { dateTime } from '../../../../lib/format';
import { Alert } from '../../../../ui/Alert';
import { Badge } from '../../../../ui/Badge';
import { Button } from '../../../../ui/Button';
import { EmptyState } from '../../../../ui/EmptyState';
import { FilterChips } from '../../../../ui/FilterChips';
import { PageSpinner } from '../../../../ui/Spinner';
import { PERIOD_LABEL, useExtractions, useExtractionSummary, type ExtractionCounts, type ExtractionRow, type ExtractionStatus, type ExtractionView, type OpsPeriod } from './api';
import { ExtractionSheet } from './ExtractionSheet';
import { CappedTable, PeriodChips, share } from './shared';

const STEP = 20;
const MAX = 200;

export const lobText = (lob?: Lob) => (lob ? LOB[lob] ?? lob : 'Not detected');

export function statusTone(status: ExtractionStatus) {
  return status === 'FAILED' ? 'danger' : status === 'APPLIED' ? 'success' : status === 'NEEDS_REVIEW' || status === 'EXTRACTED' ? 'brand' : 'neutral';
}

const rateCells = (c: ExtractionCounts) => [
  c.total,
  <span className={c.failed ? 'font-semibold text-danger' : ''}>{share(c.failed, c.total)}</span>,
  <span className={c.withIssues ? 'text-warn' : ''}>{share(c.withIssues, c.succeeded)}</span>,
];

/** Policy-copy readings across tenants: failure and issue rates per insurer and LOB, and the readings themselves. */
export function ExtractionsView() {
  const [period, setPeriod] = useState<OpsPeriod>('WEEK');
  const [view, setView] = useState<ExtractionView>('FAILED');
  const [lob, setLob] = useState<Lob>();
  const [insurer, setInsurer] = useState<string>();
  const [limit, setLimit] = useState(STEP);
  const [selected, setSelected] = useState<ExtractionRow>();
  const summary = useExtractionSummary(period);
  const list = useExtractions(view, period, limit, lob, insurer);
  const s = summary.data;
  const items = list.data?.items ?? [];
  const exact = !lob && !insurer;
  const reset = () => setLimit(STEP);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <PeriodChips value={period} onChange={(p) => { setPeriod(p); reset(); }} />
        {s && (
          <p className="text-sm text-muted">
            {s.totals.total} readings · {share(s.totals.failed, s.totals.total)} failed · {share(s.totals.withIssues, s.totals.succeeded)} of finished with issues
            {s.totals.inProgress ? ` · ${s.totals.inProgress} running` : ''}
          </p>
        )}
      </div>
      {summary.error && <Alert>{problemMessage(summary.error)}</Alert>}

      {s && (
        <div className="grid gap-3 lg:grid-cols-2">
          <CappedTable label="By insurer" rows={s.insurers} head={['Insurer', 'Read', 'Failed', 'Issues']}
            rowKey={(r) => r.insurer ?? '-'}
            cells={(r) => [r.insurer ?? <span className="text-muted">Not matched</span>, ...rateCells(r.counts)]}
            onPick={(r) => { if (r.insurer) { setInsurer(r.insurer); reset(); } }}
            empty="No readings in this period." />
          <CappedTable label="By line of business" rows={s.lobs} head={['LOB', 'Read', 'Failed', 'Issues']}
            rowKey={(r) => r.lob ?? '-'}
            cells={(r) => [lobText(r.lob), ...rateCells(r.counts)]}
            onPick={(r) => { if (r.lob) { setLob(r.lob); reset(); } }}
            empty="No readings in this period." />
        </div>
      )}

      <FilterChips<ExtractionView> label="Readings" value={view} onChange={(v) => { if (v) { setView(v); reset(); } }} options={[
        { value: 'FAILED', label: 'Failed', count: exact ? s?.totals.failed : undefined, tone: 'danger' },
        { value: 'ISSUES', label: 'With issues', count: exact ? s?.totals.withIssues : undefined, tone: 'warn' },
        { value: 'ALL', label: 'All', count: exact ? s?.totals.total : undefined },
      ]} />
      {(lob || insurer) && (
        <div className="flex flex-wrap gap-2 text-sm">
          {insurer && <Pill label={insurer} onClear={() => { setInsurer(undefined); reset(); }} />}
          {lob && <Pill label={lobText(lob)} onClear={() => { setLob(undefined); reset(); }} />}
        </div>
      )}

      {list.isLoading ? (
        <PageSpinner />
      ) : list.error ? (
        <Alert>{problemMessage(list.error)}</Alert>
      ) : items.length === 0 ? (
        <EmptyState icon={ScanText} title="Nothing here">No matching readings in the last {PERIOD_LABEL[period]}.</EmptyState>
      ) : (
        <>
          <ul aria-label="Readings" className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-canvas">
            {items.map((e) => (
              <li key={e.id}>
                <button type="button" onClick={() => setSelected(e)} className="flex w-full items-start gap-3 px-3 py-3 text-left hover:bg-rail/60">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{e.tenantName} · {lobText(e.lob)}</span>
                    <span className="block truncate text-sm text-muted">
                      {e.insurer ?? 'Insurer not matched'}
                      {e.errorCode ? ` · ${e.errorCode}` : ''}
                      {e.issueCount ? ` · ${e.issueCount} open ${e.issueCount === 1 ? 'issue' : 'issues'}` : ''}
                      {e.warningCount ? ` · ${e.warningCount} ${e.warningCount === 1 ? 'warning' : 'warnings'}` : ''}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <Badge tone={statusTone(e.status)}><span className="text-xs">{e.status.replace('_', ' ')}</span></Badge>
                    <span className="text-[13px] text-muted">{dateTime(e.requestedAt)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {list.data?.hasMore && limit < MAX && (
            <div className="flex justify-center">
              <Button variant="secondary" loading={list.isFetching} onClick={() => setLimit((l) => Math.min(l + STEP, MAX))}>Show more</Button>
            </div>
          )}
        </>
      )}

      {selected && <ExtractionSheet row={selected} onClose={() => setSelected(undefined)} />}
    </div>
  );
}

function Pill({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <button type="button" onClick={onClear} className="flex h-9 max-w-full items-center gap-1 rounded-full bg-brand-soft px-3 text-brand-strong">
      <span className="truncate">{label}</span> <X className="size-4 shrink-0" aria-label={`Clear ${label}`} />
    </button>
  );
}
