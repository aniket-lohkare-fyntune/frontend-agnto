import { CalendarClock, FilePlus2, MessageSquarePlus, SlidersHorizontal, UserRoundPlus, FileWarning } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router';
import { problemMessage } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { mayLand, useLandingView } from '../../lib/landingView';
import { compactMoney } from '../../lib/format';
import { Alert } from '../../ui/Alert';
import { Button, ButtonLink } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { FilterChips } from '../../ui/FilterChips';
import { PageHeader } from '../../ui/PageHeader';
import { PeriodSummary } from '../../ui/PeriodSummary';
import { RowActions } from '../../ui/RowActions';
import { SearchInput } from '../../ui/SearchInput';
import { PageSpinner } from '../../ui/Spinner';
import { useClaimAccess, useClaims, useClaimSummary } from './api';
import { ClaimBadges, coverText, NextAction } from './ClaimBits';
import { ClaimFilterSheet } from './ClaimFilterSheet';
import { daysOpenText } from './insurerModel';
import { chipOptions, filterCount, filtersToParams, handlerLabel, isEnded, isUnfiltered, LANDING_FALLBACKS, monthItems, parseFilters, VIEWS } from './labels';
import type { ClaimFilters, ClaimListView, ClaimRow } from './types';

/** What a list row can start on the claim page (`?do=`). */
export type QuickClaimAction = 'assign' | 'next' | 'contact';

/** Claims the caller can see: one queue, all of its state in the URL (view, chip, search, filters, page). */
export function ClaimsPage() {
  const { me } = useAuth();
  const access = useClaimAccess();
  const navigate = useNavigate();
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  // A handler opens on My cases, unless it is empty and another view isn't (see useLandingView); others on All.
  // Only a bare URL lands elsewhere: a view, search or filter in it keeps the usual view.
  const baseView: ClaimListView = access.handle ? 'MINE' : 'ALL';
  const [bareUrl] = useState(() => mayLand(params));
  const landing = useLandingView(baseView, !bareUrl || baseView !== 'MINE', LANDING_FALLBACKS);
  const defaultView = landing.view;
  const parsed = parseFilters(params, defaultView);
  const filters: ClaimFilters & { view: ClaimListView; page: number } =
    parsed.view === 'TEAM' && !me?.teamScope ? { ...parsed, view: defaultView } : parsed;
  const { view } = filters;
  const handlerName = params.get('handlerName') ?? undefined;
  const query = filters.q ?? '';
  const [text, setText] = useState(query);
  const [filtering, setFiltering] = useState(false);
  useEffect(() => setText((t) => (t.trim() === query ? t : query)), [query]);

  // SearchInput re-runs its timer when onSearch changes, so keep it stable and read the URL through a ref.
  const live = useRef({ params, setParams, defaultView, handlerName, settle: landing.settle });
  live.current = { params, setParams, defaultView, handlerName, settle: landing.settle };
  const write = useCallback((patch: Partial<ClaimFilters>, name?: string) => {
    const { params: current, setParams: update, defaultView: fallback, handlerName: keptName, settle } = live.current;
    settle(); // any change the user makes locks the view on screen; a later landing pick must not switch it
    const now = parseFilters(current, fallback);
    const next = filtersToParams({ ...now, page: 0, ...patch }, fallback);
    const handler = 'handlerId' in patch ? (patch.handlerId ? name : undefined) : keptName;
    if (next.get('handlerId') && handler) next.set('handlerName', handler);
    update(next, { replace: true });
  }, []);
  const search = useCallback((value: string) => {
    const { params: current, defaultView: fallback } = live.current;
    if ((parseFilters(current, fallback).q ?? '') === value) return;
    write({ q: value || undefined });
  }, [write]);

  const list = useClaims(filters, view, !landing.pending);
  const summary = useClaimSummary(view);
  const counted = !!summary.data && !summary.isPlaceholderData && isUnfiltered(filters);
  const rows = list.data?.content ?? [];
  const extra = filterCount(filters);
  const dirty = extra > 0 || !!filters.q;
  const from = location.pathname + location.search;

  const open = (r: ClaimRow) => navigate(r.intakeState === 'DRAFT' ? `/claims/${r.id}/intake` : `/claims/${r.id}`, { state: { from } });
  const start = (r: ClaimRow, action: QuickClaimAction) => () => navigate(`/claims/${r.id}?do=${action}`, { state: { from, quick: true } });
  const live_ = (r: ClaimRow) => r.intakeState === 'COMPLETE' && r.entryMode !== 'HISTORICAL' && !isEnded(r.status);
  const actions = (r: ClaimRow) => (
    <RowActions
      label={r.reference}
      actions={[
        { key: 'assign', label: access.assign ? 'Assign' : 'Assign to me', icon: UserRoundPlus, onSelect: start(r, 'assign'),
          hidden: !live_(r) || !(access.assign || (access.handle && r.handlerUserId !== me?.user.id)) },
        { key: 'next', label: 'Set next action', icon: CalendarClock, onSelect: start(r, 'next'), hidden: !live_(r) || !access.handle },
        { key: 'contact', label: 'Log contact', icon: MessageSquarePlus, onSelect: start(r, 'contact'), hidden: r.intakeState === 'DRAFT' || !(access.report || access.handle) },
      ]}
    />
  );
  const clearAll = () => write({ q: undefined, lobGroup: undefined, lob: undefined, insurerId: undefined, handlerId: undefined, status: undefined, eventFrom: undefined, eventTo: undefined, reportedFrom: undefined, reportedTo: undefined });

  const views = VIEWS.filter((v) => (v.value === 'TEAM' ? !!me?.teamScope : v.value === 'MINE' ? access.handle : v.value === 'DRAFTS' ? access.report : true));
  const viewOptions = views.map((v) => ({
    value: v.value,
    label: v.label,
    count: counted && summary.data ? (summary.data[v.count] as number) : undefined,
  }));
  // The tab counts don't depend on the view or filters, so the first summary decides where the page lands.
  const tabCounts = summary.data && !summary.isPlaceholderData ? summary.data : undefined;
  const { offer } = landing;
  useEffect(() => {
    if (tabCounts) offer(views.map((v) => ({ value: v.value, count: tabCounts[v.count] as number })));
    else if (summary.failureCount > 0) offer([]); // first failed attempt: keep the usual view rather than wait out retries
    // `views` follows the caller's permissions, fixed for the visit.
  }, [tabCounts, summary.failureCount, offer]);

  return (
    <>
      <PageHeader
        title="Claims"
        subtitle="Recorded claims and where each one stands. Brocore records what the insurer does; it never decides or pays."
        actions={access.report && <ButtonLink to="/claims/new" state={{ from }}><FilePlus2 className="size-4" /> Record claim</ButtonLink>}
      />
      {summary.error && !summary.data && <div className="mb-5"><Alert>{problemMessage(summary.error)}</Alert></div>}
      {summary.data && view !== 'DRAFTS' && <PeriodSummary items={monthItems(summary.data, compactMoney)} />}
      <div className="mb-5 flex flex-col gap-4">
        <FilterChips label="View" variant="underline" value={view} onChange={(v) => v && write({ view: v, chip: undefined })} options={viewOptions} />
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <SearchInput label="Search claims" placeholder="Claim, person, policy or insurer claim no." clearLabel="Clear claim search"
            value={text} onChange={setText} onSearch={search} />
          <Button variant="secondary" className="self-start sm:self-auto" onClick={() => setFiltering(true)} aria-label={extra ? `More filters, ${extra} applied` : 'More filters'}>
            <SlidersHorizontal className="size-4" /> More filters{extra > 0 && <span className="tabular-nums">· {extra}</span>}
          </Button>
          {dirty && <Button variant="ghost" onClick={() => { setText(''); clearAll(); }}>Clear filters</Button>}
        </div>
        {view !== 'DRAFTS' && <FilterChips label="Claim queue" value={filters.chip} onChange={(chip) => write({ chip })} options={chipOptions(summary.data, counted)} />}
      </div>

      <div className="min-h-64">
        {list.isLoading || landing.pending ? (
          <PageSpinner />
        ) : list.error && !list.data ? (
          <div className="flex flex-col items-start gap-3">
            <Alert>{problemMessage(list.error)}</Alert>
            <Button variant="secondary" onClick={() => void list.refetch()}>Try again</Button>
          </div>
        ) : !rows.length ? (
          dirty ? (
            <EmptyState icon={FileWarning} title="No claims match">
              Nothing fits the search and filters.
              <div className="mt-3"><Button variant="secondary" onClick={() => { setText(''); clearAll(); }}>Clear filters</Button></div>
            </EmptyState>
          ) : (
            <EmptyState icon={FileWarning} title={view === 'DRAFTS' ? 'No drafts' : 'No claims in this view'}>
              {view === 'DRAFTS' ? 'Claims you save without recording them wait here.' : 'Claims you record or are asked to handle appear here.'}
            </EmptyState>
          )
        ) : (
          <>
            <p role="status" className="mb-3 text-sm text-muted">
              {list.data?.totalElements} {list.data?.totalElements === 1 ? 'claim' : 'claims'}
              {view === 'DRAFTS' ? ' · newest first' : filters.chip === 'QUERY_RAISED' ? ' · longest-open query first' : ' · urgent and overdue first'}
            </p>
            <div className="hidden overflow-x-auto rounded-xl border border-line xl:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-line bg-rail text-muted">
                  <tr>
                    {['Claim / person', 'Cover / route', 'Status', ...(filters.chip === 'QUERY_RAISED' ? ['Query'] : []), 'Next action / due', 'Handler', ''].map((h, i) => (
                      <th key={i} scope="col" className="px-4 py-3 font-medium">{h || <span className="sr-only">Actions</span>}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((r) => (
                    <tr key={r.id} className="cursor-pointer align-top hover:bg-rail/60" onClick={() => open(r)}>
                      <td className="px-4 py-4">
                        <Link to={r.intakeState === 'DRAFT' ? `/claims/${r.id}/intake` : `/claims/${r.id}`} state={{ from }} onClick={(e) => e.stopPropagation()} className="font-semibold hover:underline">
                          {r.reference}
                        </Link>
                        <p>{r.customerName ?? <span className="text-muted">Customer not known</span>}</p>
                        {r.insuredName && r.insuredName !== r.customerName && <p className="text-muted">{r.insuredName}</p>}
                      </td>
                      <td className="px-4 py-4">
                        <p>{coverText(r) || <span className="text-muted">Not chosen yet</span>}</p>
                        <p className="text-muted">{[r.insurerName, r.policyNumber, r.insurerClaimNumber && `Insurer no. ${r.insurerClaimNumber}`].filter(Boolean).join(' · ')}</p>
                      </td>
                      <td className="px-4 py-4"><ClaimBadges c={r} /></td>
                      {filters.chip === 'QUERY_RAISED' && <td className="px-4 py-4 tabular-nums" data-testid="query-days">{r.queryDaysOpen != null ? `${r.queryDaysOpen} ${r.queryDaysOpen === 1 ? 'day' : 'days'}` : '—'}</td>}
                      <td className="px-4 py-4"><NextAction c={r} /></td>
                      <td className="px-4 py-4">{r.handlerName ?? <span className="text-muted">{handlerLabel(r)}</span>}</td>
                      <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>{actions(r)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="divide-y divide-line xl:hidden">
              {rows.map((r) => (
                <li key={r.id} className="flex cursor-pointer items-start gap-2 py-4" onClick={() => open(r)}>
                  <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <div className="flex items-start justify-between gap-3">
                      <Link to={r.intakeState === 'DRAFT' ? `/claims/${r.id}/intake` : `/claims/${r.id}`} state={{ from }} onClick={(e) => e.stopPropagation()} className="min-w-0">
                        <p className="font-semibold">{r.reference} · {r.customerName ?? 'Customer not known'}</p>
                      </Link>
                    </div>
                    <ClaimBadges c={r} />
                    {r.queryDaysOpen != null && <p className="text-sm font-medium text-warn" data-testid="query-days">Query {daysOpenText(r.queryDaysOpen)}</p>}
                    <p className="text-sm text-muted">{coverText(r) || 'Not chosen yet'}</p>
                    {(r.insurerName || r.policyNumber) && <p className="text-sm text-muted">{[r.insurerName, r.policyNumber, r.insurerClaimNumber && `Insurer no. ${r.insurerClaimNumber}`].filter(Boolean).join(' · ')}</p>}
                    <p className="text-sm"><NextAction c={r} /></p>
                    <p className="text-sm text-muted">{handlerLabel(r)}</p>
                  </div>
                  <div onClick={(e) => e.stopPropagation()}>{actions(r)}</div>
                </li>
              ))}
            </ul>
            {(list.data?.totalPages ?? 0) > 1 && (
              <div className="mt-5 flex items-center justify-between gap-3">
                <Button variant="secondary" disabled={filters.page === 0} onClick={() => write({ page: filters.page - 1 })}>Previous</Button>
                <span className="text-sm text-muted">Page {filters.page + 1} of {list.data?.totalPages}</span>
                <Button variant="secondary" disabled={filters.page + 1 >= (list.data?.totalPages ?? 0)} onClick={() => write({ page: filters.page + 1 })}>Next</Button>
              </div>
            )}
            {list.error && <div className="mt-4"><Alert>{problemMessage(list.error)}</Alert></div>}
          </>
        )}
      </div>
      {filtering && (
        <ClaimFilterSheet filters={filters} handlerName={handlerName} onClose={() => setFiltering(false)}
          onApply={(patch, name) => { write(patch, name); setFiltering(false); }} />
      )}
    </>
  );
}
