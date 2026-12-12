import { Inbox, RefreshCw, SlidersHorizontal, X } from 'lucide-react';
import { useState } from 'react';
import { Outlet, useLocation, useMatch, useNavigate } from 'react-router';
import { problemMessage } from '../../../lib/api';
import { PERMS, useAuth } from '../../../lib/auth';
import { LOB } from '../../../lib/enums';
import { Alert } from '../../../ui/Alert';
import { Button } from '../../../ui/Button';
import { EmptyState } from '../../../ui/EmptyState';
import { PageHeader } from '../../../ui/PageHeader';
import { DEFAULT_PERIOD } from '../../../lib/period';
import { PeriodSummary } from '../../../ui/PeriodSummary';
import { PageSpinner } from '../../../ui/Spinner';
import { SearchInput } from '../../../ui/SearchInput';
import { useInsurers } from '../../platform/api';
import { useCaseQueue, useCaseSummary, useQueueCounts } from '../api';
import { PENDING_WITH, QUEUE_VIEWS } from '../outcome';
import type { CaseQueueFilters, QueueView } from '../types';
import { CaseQueueCard } from './CaseQueueCard';
import { CaseQueueFilterSheet } from './CaseQueueFilterSheet';
import { CaseQueueTable } from './CaseQueueTable';
import { useCaseQueueFilters } from './useCaseQueueFilters';
import { daysText } from '../../../lib/format';

/** `/proposals`: the operations work queue (S6.1); agents see their own proposals here too. */
export function CaseQueuePage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const { search } = useLocation();
  const openId = useMatch('/proposals/:caseId')?.params.caseId;
  const { filters, setFilters, patch, inStageSort, setInStageSort } = useCaseQueueFilters();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [q, setQ] = useState('');
  const queryFilters = { ...filters, q: q || undefined };
  const view: QueueView = filters.view ?? 'open';
  const list = useCaseQueue(queryFilters, inStageSort);
  const cases = list.data?.pages.flatMap((p) => p.content) ?? [];
  const total = list.data?.pages[0]?.totalElements;
  const underwriter = can(PERMS.caseUnderwrite);

  // Each tab's count under the other filters.
  const tabFilters = QUEUE_VIEWS.map((v) => ({ ...queryFilters, view: v.value }));
  const counts = useQueueCounts(tabFilters);
  const extraFilters = Object.keys(filters).filter((k) => k !== 'view' && k !== 'ownerName').length;

  const summary = useCaseSummary(DEFAULT_PERIOD);
  const kpi = summary.data;

  const open = (id: string) => navigate({ pathname: `/proposals/${id}`, search });

  return (
    <>
      <PageHeader
        title="Proposals"
        subtitle={underwriter ? 'Take over a proposal and move it forward' : 'Your proposals with operations and the insurer'}
        actions={
          <Button variant="ghost" onClick={() => list.refetch()} loading={list.isRefetching && !list.isFetchingNextPage} aria-label="Refresh the list" className="h-11">
            <RefreshCw className="size-4" /> <span className="hidden md:inline">Refresh</span>
          </Button>
        }
      />

      {summary.error && !kpi && <Alert>{problemMessage(summary.error)}</Alert>}
      {kpi && (
        <>
          <PeriodSummary
            items={[
              { value: kpi.submittedInPeriod, label: 'submitted' },
              { value: kpi.issued, label: 'issued' },
              { value: kpi.rejectedOrWithdrawn, label: 'rejected or withdrawn' },
              { value: daysText(kpi.avgDaysToIssue), label: 'avg days to issue' },
            ]}
          />
          {kpi.returned > 0 && (
            <p className="mb-3 text-sm text-muted">
              <span className="font-semibold tabular-nums text-warn">{kpi.returned}</span> returned
            </p>
          )}
        </>
      )}

      <div className="sticky top-0 z-20 -mx-4 flex flex-col gap-3 bg-canvas/95 px-4 pb-3 backdrop-blur md:static md:mx-0 md:px-0">
        <div className="flex items-center gap-2">
          <SearchInput value={searchText} onChange={setSearchText} onSearch={setQ}
            label="Search proposals" placeholder="Name, mobile, email, insurer or product" clearLabel="Clear search" />
          <Button variant="secondary" size="lg" onClick={() => setFiltersOpen(true)} aria-label="Filters" className="relative shrink-0 md:h-11">
            <SlidersHorizontal className="size-4" />
            <span className="hidden md:inline">Filters</span>
            {extraFilters > 0 && <span className="absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full bg-brand text-[11px] text-brand-ink">{extraFilters}</span>}
          </Button>
        </div>
        <div className="-mx-4 flex min-w-0 gap-2 overflow-x-auto px-4 md:mx-0 md:px-0" role="tablist" aria-label="Stage">
          {QUEUE_VIEWS.map((v, i) => {
            const on = view === v.value;
            const n = counts[i]?.data;
            return (
              <button
                key={v.value}
                role="tab"
                aria-selected={on}
                onClick={() => patch({ view: v.value === 'open' ? undefined : v.value })}
                className={`inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-medium ${on ? 'bg-brand text-brand-ink' : 'bg-rail text-ink hover:bg-line'}`}
              >
                {v.label}
                {n !== undefined && <span className={`tabular-nums ${on ? 'opacity-90' : 'text-muted'}`}>{n}</span>}
              </button>
            );
          })}
        </div>
        <QueueActiveFilters filters={filters} onRemove={(k) => patch(k === 'ownerId' ? { ownerId: undefined, ownerName: undefined } : { [k]: undefined })} onClear={() => setFilters({ view: filters.view })} />
      </div>

      <div aria-live="polite" className="sr-only">
        {total !== undefined ? `${total} ${total === 1 ? 'proposal' : 'proposals'}` : ''}
      </div>

      {list.isLoading ? (
        <PageSpinner />
      ) : list.error ? (
        <div className="flex flex-col items-start gap-3">
          <Alert>{problemMessage(list.error)}</Alert>
          <Button variant="secondary" onClick={() => list.refetch()}>
            Try again
          </Button>
        </div>
      ) : cases.length === 0 ? (
        <EmptyState icon={Inbox} title={q || extraFilters ? 'No matching proposals' : view === 'issued' ? 'Nothing issued yet' : view === 'closed' ? 'Nothing rejected or withdrawn' : 'Nothing waiting here'}>
          {extraFilters ? (
            <Button variant="ghost" onClick={() => setFilters({ view: filters.view })}>
              Clear filters
            </Button>
          ) : q ? (
            'Try a different search.'
          ) : underwriter ? (
            'Submitted proposals land here as agents send them.'
          ) : (
            'Proposals you submit show up here with what each is waiting on.'
          )}
        </EmptyState>
      ) : (
        <>
          <ul className="md:hidden">
            {cases.map((c) => (
              <CaseQueueCard key={c.id} c={c} />
            ))}
          </ul>
          <div className="hidden md:block" aria-busy={list.isPlaceholderData}>
            <CaseQueueTable cases={cases} openId={openId} onOpen={open} inStageSort={inStageSort} onInStageSort={setInStageSort} />
          </div>
          <p className="pt-3 text-center text-sm text-muted">
            Showing {cases.length} of {total}
          </p>
          {list.hasNextPage && (
            <div className="flex justify-center pt-2">
              <Button variant="secondary" size="lg" onClick={() => list.fetchNextPage()} loading={list.isFetchingNextPage} disabled={list.isPlaceholderData}>
                Show more
              </Button>
            </div>
          )}
        </>
      )}

      <CaseQueueFilterSheet open={filtersOpen} onClose={() => setFiltersOpen(false)} value={filters} onApply={(f) => setFilters({ ...f, view: filters.view })} />
      <Outlet />
    </>
  );
}

function QueueActiveFilters({ filters, onRemove, onClear }: { filters: CaseQueueFilters; onRemove: (k: keyof CaseQueueFilters) => void; onClear: () => void }) {
  const insurers = useInsurers();
  const chips: [keyof CaseQueueFilters, string, string][] = [];
  if (filters.ops) chips.push(['ops', 'Ops', filters.ops === 'mine' ? 'Mine' : 'Unassigned']);
  if (filters.pendingWith) chips.push(['pendingWith', 'Pending with', PENDING_WITH[filters.pendingWith]]);
  if (filters.minDays) chips.push(['minDays', 'In stage', `${filters.minDays}+ days`]);
  if (filters.insurerId) chips.push(['insurerId', 'Insurer', insurers.data?.find((i) => i.id === filters.insurerId)?.name ?? '…']);
  if (filters.lob) chips.push(['lob', 'LOB', LOB[filters.lob] ?? filters.lob]);
  if (filters.ownerId) chips.push(['ownerId', 'Owner', filters.ownerName ?? 'Selected agent']);
  if (!chips.length) return null;
  return (
    <ul className="flex flex-wrap items-center gap-2">
      {chips.map(([key, label, value]) => (
        <li key={key}>
          <button type="button" onClick={() => onRemove(key)} className="inline-flex h-11 items-center gap-1.5 rounded-lg bg-brand-soft px-3 text-sm" aria-label={`Remove ${label} filter: ${value}`}>
            <span className="text-brand">{label}:</span> {value}
            <X className="size-3.5 text-danger" aria-hidden />
          </button>
        </li>
      ))}
      {chips.length > 1 && (
        <li>
          <button type="button" onClick={onClear} className="h-11 rounded-lg px-2 text-sm font-semibold text-brand hover:bg-brand-soft">
            Clear all
          </button>
        </li>
      )}
    </ul>
  );
}
