import { CirclePlus, Inbox, Search, SlidersHorizontal, X } from 'lucide-react';
import { useState } from 'react';
import { Outlet } from 'react-router';
import { problemMessage } from '../../lib/api';
import { PERMS, useAuth } from '../../lib/auth';
import { STAGE, type Stage } from '../../lib/enums';
import { Alert } from '../../ui/Alert';
import { Button, ButtonLink } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { FilterChips } from '../../ui/FilterChips';
import { PageHeader } from '../../ui/PageHeader';
import { DEFAULT_PERIOD } from '../../lib/period';
import { PeriodSummary } from '../../ui/PeriodSummary';
import { PageSpinner } from '../../ui/Spinner';
import { controlClass } from '../../ui/TextInput';
import { ActiveFilters } from './ActiveFilters';
import { useLeadList, useLeadSummary } from './api';
import { CustomerResults } from './CustomerResults';
import { LeadCard } from './LeadCard';
import { LeadFilterSheet } from './LeadFilterSheet';
import { percentText } from '../../lib/format';
import { LeadTable } from './LeadTable';
import type { LeadAttention } from './types';
import { useLeadFilters } from './useLeadFilters';

const STAGE_TABS: (Stage | undefined)[] = [undefined, 'OPEN', 'CONTACTED', 'QUOTED', 'PROPOSAL', 'WON', 'LOST'];

export function LeadListPage() {
  const { can } = useAuth();
  const { filters, setFilters, patch } = useLeadFilters();
  const [q, setQ] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const list = useLeadList(filters);
  const summary = useLeadSummary(DEFAULT_PERIOD);
  const kpi = summary.data;
  const leads = list.data?.pages.flatMap((p) => p.content) ?? [];
  const total = list.data?.pages[0]?.totalElements;
  const searching = q.trim().length > 0;
  const extraFilters = Object.keys(filters).filter((k) => k !== 'stage' && k !== 'attention').length;
  // An attention chip shows its list alone, so the list holds exactly the chip's count.
  const attend = (attention: LeadAttention | undefined) => setFilters(attention ? { attention } : {});

  return (
    <>
      <PageHeader
        title="Leads"
        subtitle={total !== undefined && !searching ? `${total} ${total === 1 ? 'lead' : 'leads'}` : undefined}
        actions={
          can(PERMS.leadCreate) && (
            <div className="hidden md:block">
              <ButtonLink to="/leads/new">
                <CirclePlus className="size-4" /> New lead
              </ButtonLink>
            </div>
          )
        }
      />

      {summary.error && !searching && (
        <div className="mb-5">
          <Alert>{problemMessage(summary.error)}</Alert>
        </div>
      )}
      {kpi && !summary.error && !searching && (
        <PeriodSummary
          items={[
            { value: kpi.created, label: 'created' },
            { value: kpi.won, label: 'won' },
            { value: kpi.lost, label: 'lost' },
            { value: percentText(kpi.conversionPercent), label: 'conversion' },
          ]}
        />
      )}

      {kpi && !summary.error && !searching && (
        <div className="-mx-4 mb-3 flex items-center gap-3 overflow-x-auto px-4 md:mx-0 md:px-0">
          <span className="shrink-0 text-sm text-muted">
            <span className="font-semibold tabular-nums text-ink">{kpi.open}</span> open
          </span>
          <FilterChips<LeadAttention>
            label="Needs attention"
            value={filters.attention}
            onChange={(v) => attend(v === filters.attention ? undefined : v)}
            options={[
              { value: 'OVERDUE_FOLLOW_UP', label: 'Overdue follow-up', count: kpi.overdueFollowUps, tone: 'danger' },
              { value: 'NO_FOLLOW_UP', label: 'No follow-up', count: kpi.noFollowUp, tone: 'warn' },
              { value: 'STALE', label: 'Inactive 7+ Days', count: kpi.stale, tone: 'warn' },
            ]}
          />
        </div>
      )}

      <div className="sticky top-0 z-20 -mx-4 flex flex-col gap-3 bg-canvas/95 px-4 pb-3 backdrop-blur md:static md:mx-0 md:px-0">
        <div className="flex gap-2">
          <label className="relative flex-1">
            <span className="sr-only">Search customers</span>
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search customer name or mobile"
              className={controlClass(false, 'h-12 pl-9 md:h-11')}
            />
            {searching && (
              <button type="button" onClick={() => setQ('')} aria-label="Clear search" className="absolute inset-y-0 right-0 grid w-10 place-items-center text-muted">
                <X className="size-4" />
              </button>
            )}
          </label>
          <Button variant="secondary" size="lg" onClick={() => setFiltersOpen(true)} aria-label="Filters" className="relative md:h-11">
            <SlidersHorizontal className="size-4" />
            <span className="hidden md:inline">Filters</span>
            {extraFilters > 0 && <span className="absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full bg-brand text-[11px] text-brand-ink">{extraFilters}</span>}
          </Button>
        </div>

        {!searching && (
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0" role="tablist" aria-label="Stage">
            {STAGE_TABS.map((s) => {
              const on = filters.stage === s;
              return (
                <button
                  key={s ?? 'all'}
                  role="tab"
                  aria-selected={on}
                  onClick={() => patch({ stage: s })}
                  className={`h-9 shrink-0 rounded-full px-4 text-sm font-medium ${on ? 'bg-brand text-brand-ink' : 'bg-rail text-ink hover:bg-line'}`}
                >
                  {s ? STAGE[s] : 'All'}
                </button>
              );
            })}
          </div>
        )}
        {!searching && (
          <ActiveFilters
            filters={filters}
            onRemove={(k) => patch({ [k]: undefined })}
            onClear={() => setFilters({ stage: filters.stage })}
          />
        )}
      </div>

      {searching ? (
        <CustomerResults q={q} />
      ) : list.isLoading ? (
        <PageSpinner />
      ) : list.error ? (
        <Alert>{problemMessage(list.error)}</Alert>
      ) : leads.length === 0 ? (
        <EmptyState icon={Inbox} title="No leads here">
          {Object.keys(filters).length ? 'Try removing a filter.' : 'New enquiries you capture or are assigned will show up here.'}
        </EmptyState>
      ) : (
        <>
          <ul className="md:hidden">
            {leads.map((l) => (
              <LeadCard key={l.id} lead={l} />
            ))}
          </ul>
          <div className="hidden md:block">
            <LeadTable leads={leads} />
          </div>
          {list.hasNextPage && (
            <div className="flex justify-center pt-4">
              <Button variant="secondary" onClick={() => list.fetchNextPage()} loading={list.isFetchingNextPage}>
                Show more leads
              </Button>
            </div>
          )}
        </>
      )}

      <LeadFilterSheet open={filtersOpen} onClose={() => setFiltersOpen(false)} value={filters} onApply={(f) => setFilters({ ...f, stage: filters.stage })} />
      <Outlet />
    </>
  );
}
