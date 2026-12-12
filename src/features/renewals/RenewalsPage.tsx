import { Copy, NotebookPen, Phone, RefreshCcw, RefreshCw, Repeat, SlidersHorizontal, UserRoundPlus, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Outlet, useNavigate, useSearchParams } from 'react-router';
import { problemMessage } from '../../lib/api';
import { PERMS, useAuth } from '../../lib/auth';
import { LOB, type Lob } from '../../lib/enums';
import { date, daysFrom, percentText, plainDate } from '../../lib/format';
import { Alert } from '../../ui/Alert';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { todayIso } from '../../ui/DateField';
import { EmptyState } from '../../ui/EmptyState';
import { FilterChips } from '../../ui/FilterChips';
import { RowActions } from '../../ui/RowActions';
import type { Action as RenewalAction } from './RenewalItemSheet';
import { PageHeader } from '../../ui/PageHeader';
import { DEFAULT_PERIOD } from '../../lib/period';
import { PeriodSummary } from '../../ui/PeriodSummary';
import { PageSpinner } from '../../ui/Spinner';
import { SearchInput } from '../../ui/SearchInput';
import { useToast } from '../../ui/Toast';
import { useInsurers } from '../platform/api';
import { useRenewalItems, useRenewalSummary } from './api';
import { RenewalFilterSheet, type RenewalFilterValues } from './RenewalFilterSheet';
import { COMPONENT, OUTCOME, RENEWAL_POLICY_STATUS, cancelledSuccessorNote, WORK_STATE, type RenewalBucket, type RenewalItem, type RenewalPolicyStatus, type RenewalResult } from './types';

const SHEET_FILTERS = ['lob', 'insurerId', 'policyStatus', 'who', 'bucket', 'expiresFrom', 'expiresTo', 'closedFrom', 'closedTo'] as const;
const RESULTS: RenewalResult[] = ['RENEWED', 'LOST', 'NOT_APPLICABLE'];
const RESULT_LABEL: Record<RenewalResult, string> = { RENEWED: 'Renewed with us', LOST: 'Lost', NOT_APPLICABLE: 'Not applicable' };

/** The closed view's search for a closing-day range and optional outcome group; the summary's "this month" is 1st to today. */
function closedSearch(from: string, to: string, result?: RenewalResult): string {
  const next = new URLSearchParams({ view: 'closed', closedFrom: from, closedTo: to });
  if (result) next.set('result', result);
  return `?${next.toString()}`;
}

/** The outcome badge and what stands behind it: the lost reason, or the new policy; plus the note. */
function OutcomeBadge({ r }: { r: RenewalItem }) {
  if (!r.outcome) return null;
  const tone = r.outcome === 'RENEWED_WITH_US' ? 'success' : r.outcome === 'NOT_APPLICABLE' ? 'neutral' : 'danger';
  return <Badge tone={tone}>{OUTCOME[r.outcome]}</Badge>;
}

/** {@code bare}: without the badge (the mobile list shows it beside the customer). */
function OutcomeCell({ r, bare = false }: { r: RenewalItem; bare?: boolean }) {
  if (!r.outcome) return null;
  const detail = r.outcome === 'RENEWED_WITH_US' ? r.successorPolicyNumber : r.lostReasonLabel;
  return (
    <>
      {!bare && <OutcomeBadge r={r} />}
      {detail && <p className="text-muted">{detail}</p>}
      {r.outcomeNote && <p className="max-w-56 truncate text-muted" title={r.outcomeNote}>{r.outcomeNote}</p>}
    </>
  );
}

const closedBy = (r: RenewalItem) => `by ${r.closedByName ?? 'system'}`;

function renewalFilterDate(value: string | null): string | undefined {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return undefined;
  const parsed = new Date(value);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value ? value : undefined;
}

/** "Expires in 12 days" / "Expired 3 days ago" against today; an expired item with grace also says how long it can still be renewed. */
export function expiryText(expiresOn: string, graceEndsOn?: string) {
  const days = daysFrom(expiresOn);
  if (days === 0) return 'Expires today';
  if (days > 0) return `Expires in ${days} ${days === 1 ? 'day' : 'days'}`;
  const expired = `Expired ${-days} ${days === -1 ? 'day' : 'days'} ago`;
  if (!graceEndsOn) return expired;
  return daysFrom(graceEndsOn) >= 0 ? `${expired} · grace till ${date(graceEndsOn)}` : `${expired} · grace over`;
}

/** What the agent sends the customer about an upcoming renewal. */
export function renewalText(r: RenewalItem) {
  const what = r.component === 'POLICY' ? 'policy' : `${COMPONENT[r.component].toLowerCase()} cover`;
  const expired = daysFrom(r.expiresOn) < 0;
  const inGrace = expired && r.graceEndsOn && daysFrom(r.graceEndsOn) >= 0;
  const urgency = inGrace ? ` before ${date(r.graceEndsOn!)}, when the grace period ends` : expired ? ' as soon as possible' : ' on time';
  return `Dear ${r.customerName}, your ${r.insurerName} ${what} ${r.policyNumber} ${expired ? 'expired' : 'expires'} on ${date(r.expiresOn)}. Reply to this message or call us and we will help you renew${urgency}.`;
}

export function ExpiryBadge({ item }: { item: RenewalItem }) {
  if (item.workState === 'CLOSED') return <Badge>{WORK_STATE.CLOSED}</Badge>;
  const days = daysFrom(item.expiresOn);
  const inGrace = days < 0 && item.graceEndsOn !== undefined && daysFrom(item.graceEndsOn) >= 0;
  return <Badge tone={inGrace ? 'warn' : days < 0 ? 'danger' : days <= 7 ? 'warn' : 'neutral'}>{expiryText(item.expiresOn, item.graceEndsOn)}</Badge>;
}

/** Expiring policies to renew: one item per policy (or motor OD / TP component), owned and followed up by hand. */
export function RenewalsPage() {
  const { can } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const bucket = (params.get('bucket') as RenewalBucket | null) ?? undefined;
  const who = (params.get('who') as RenewalFilterValues['who'] | null) ?? 'all';
  const lob = (params.get('lob') as Lob | null) ?? undefined;
  const insurerId = params.get('insurerId') ?? undefined;
  const statusParam = params.get('policyStatus');
  const policyStatus = statusParam && Object.hasOwn(RENEWAL_POLICY_STATUS, statusParam) ? statusParam as RenewalPolicyStatus : undefined;
  const expiresFrom = renewalFilterDate(params.get('expiresFrom'));
  const expiresTo = renewalFilterDate(params.get('expiresTo'));
  // The Closed view lists closed items by outcome group and closing day; it ignores the open-only filters.
  const closed = params.get('view') === 'closed';
  const resultParam = params.get('result');
  const result = closed && resultParam && RESULTS.includes(resultParam as RenewalResult) ? resultParam as RenewalResult : undefined;
  const closedFrom = closed ? renewalFilterDate(params.get('closedFrom')) : undefined;
  const closedTo = closed ? renewalFilterDate(params.get('closedTo')) : undefined;
  const filters: RenewalFilterValues = closed
    ? { lob, insurerId, who, status: 'ALL_OPEN', closedFrom, closedTo }
    : { lob, insurerId, policyStatus, who, status: bucket ?? 'ALL_OPEN', expiresFrom, expiresTo };
  const query = params.get('q') ?? '';
  // Typed text; the URL holds the committed search so it survives opening an item and going back.
  const [text, setText] = useState(query);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const page = Math.max(0, Math.floor(Number(params.get('page'))) || 0);
  // Back/forward changes ?q= without typing; keep the box in step.
  useEffect(() => setText((t) => (t.trim() === query ? t : query)), [query]);
  // SearchInput re-runs its timer when onSearch changes, so keep it stable and read the URL through a ref.
  const live = useRef({ params, setParams });
  live.current = { params, setParams };
  const search = useCallback((value: string) => {
    const { params: current, setParams: update } = live.current;
    if ((current.get('q') ?? '') === value) return;
    const next = new URLSearchParams(current);
    if (value) next.set('q', value);
    else next.delete('q');
    next.delete('page');
    update(next, { replace: true });
  }, []);
  const list = useRenewalItems(closed
    ? { state: 'CLOSED', result, closedFrom, closedTo, assignee: who === 'all' ? undefined : who, lob, insurerId, q: query || undefined, page }
    : { bucket, assignee: who === 'all' ? undefined : who, lob, insurerId, policyStatus, expiresFrom, expiresTo, q: query || undefined, page });
  const summary = useRenewalSummary(true, DEFAULT_PERIOD);
  const rows = list.data?.content ?? [];
  const set = (key: string, value?: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete('page');
    setParams(next, { replace: true });
  };
  const goToPage = (n: number) => {
    const next = new URLSearchParams(params);
    if (n > 0) next.set('page', String(n));
    else next.delete('page');
    setParams(next, { replace: true });
  };
  const extraFilters = closed
    ? [lob, insurerId, who === 'all' ? undefined : who, closedFrom, closedTo].filter(Boolean).length
    : [lob, insurerId, policyStatus, who === 'all' ? undefined : who, bucket, expiresFrom, expiresTo].filter(Boolean).length;
  const monthStart = `${todayIso().slice(0, 8)}01`;
  const thisMonth = closedSearch(monthStart, todayIso());
  /** Open drops the closed view's params; Closed starts on this month. */
  const switchView = (next: 'open' | 'closed') => {
    // The segmented control reports a tap on the selected view too; that must not wipe its filters.
    if ((next === 'closed') === closed) return;
    const target = new URLSearchParams(params);
    for (const k of ['view', 'result', 'closedFrom', 'closedTo', 'page', 'bucket', 'policyStatus', 'expiresFrom', 'expiresTo']) target.delete(k);
    if (next === 'closed') {
      target.set('view', 'closed');
      target.set('closedFrom', monthStart);
      target.set('closedTo', todayIso());
    }
    setParams(target, { replace: true });
  };
  // Chip counts come from this month's unfiltered summary, so show them only for this month with no other filter.
  const counts = closed && closedFrom === monthStart && closedTo === todayIso() && !lob && !insurerId && who === 'all' && !query && summary.data
    ? { all: summary.data.closed, RENEWED: summary.data.renewedWithUs, LOST: summary.data.lost,
        NOT_APPLICABLE: summary.data.closed - summary.data.renewedWithUs - summary.data.lost }
    : undefined;
  const applySheetFilters = (f: RenewalFilterValues) => {
    const next = new URLSearchParams(params);
    for (const k of ['lob', 'insurerId', 'policyStatus', 'expiresFrom', 'expiresTo', 'closedFrom', 'closedTo'] as const) {
      const v = f[k];
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (f.who === 'all') next.delete('who');
    else next.set('who', f.who);
    if (closed) {
      next.delete('bucket');
      next.delete('policyStatus');
      next.delete('expiresFrom');
      next.delete('expiresTo');
    } else if (f.status === 'ALL_OPEN') next.delete('bucket');
    else next.set('bucket', f.status);
    next.delete('page');
    setParams(next, { replace: true });
  };
  const clearSheetFilters = () => {
    const next = new URLSearchParams(params);
    for (const k of SHEET_FILTERS) next.delete(k);
    next.delete('page');
    setParams(next, { replace: true });
  };
  const open = (r: RenewalItem) => navigate({ pathname: `/renewals/${r.id}`, search: params.toString() });
  const copy = (r: RenewalItem) =>
    navigator.clipboard.writeText(renewalText(r)).then(
      () => toast('Message copied — paste it into WhatsApp or SMS'),
      () => toast('Could not copy the message', 'error'),
    );
  const start = (r: RenewalItem, action: RenewalAction) => () => {
    const next = new URLSearchParams(params);
    next.set('do', action);
    navigate({ pathname: `/renewals/${r.id}`, search: next.toString() });
  };
  const readOnly = (r: RenewalItem) => !can(PERMS.renewalWork) || r.workState === 'CLOSED';
  const contact = (r: RenewalItem) => (
    <div className="flex items-center gap-2">
      {r.customerMobile && (
        <a href={`tel:${r.customerMobile}`} aria-label={`Call ${r.customerName}`} className="grid size-11 place-items-center rounded-xl border border-line hover:bg-rail">
          <Phone className="size-4" />
        </a>
      )}
      {r.workState !== 'CLOSED' && (
        <button type="button" onClick={() => void open(r)} aria-label={`Renew ${r.customerName}`} title="Renew" className="grid size-11 place-items-center rounded-xl border border-line hover:bg-rail">
          <RefreshCcw className="size-4" />
        </button>
      )}
      <RowActions
        label={r.customerName}
        actions={[
          { key: 'assign', label: 'Assign to', icon: UserRoundPlus, onSelect: start(r, 'assign'), hidden: readOnly(r) || !can(PERMS.renewalAssign) },
          { key: 'remark', label: 'Add Remark', icon: NotebookPen, onSelect: start(r, 'remark'), hidden: readOnly(r) },
          { key: 'copy', label: 'Copy renewal message', icon: Copy, onSelect: () => void copy(r), hidden: r.workState === 'CLOSED' },
        ]}
      />
    </div>
  );

  return (
    <>
      <PageHeader
        title="Renewals"
        subtitle="Policies coming up for renewal. A renewal counts only once the insurer issues the new policy."
        actions={
          <Button variant="ghost" onClick={() => { void list.refetch(); void summary.refetch(); }} loading={list.isRefetching} aria-label="Refresh renewals">
            <RefreshCw className="size-4" />
            <span className="hidden md:inline">Refresh</span>
          </Button>
        }
      />
      {summary.error && !summary.data && (
        <div className="mb-5">
          <Alert>{problemMessage(summary.error)}</Alert>
        </div>
      )}
      {summary.data && (
        <PeriodSummary
          items={[
            { value: summary.data.closed, label: 'closed', to: { pathname: '/renewals', search: thisMonth } },
            { value: summary.data.renewedWithUs, label: 'renewed with us', to: { pathname: '/renewals', search: closedSearch(monthStart, todayIso(), 'RENEWED') } },
            { value: summary.data.lost, label: 'lost', to: { pathname: '/renewals', search: closedSearch(monthStart, todayIso(), 'LOST') } },
            { value: percentText(summary.data.retentionPercent), label: 'retention' },
          ]}
        />
      )}
      {summary.data && summary.data.missingExpiryCount > 0 && (
        <p className="mb-4 rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn">
          {summary.data.missingExpiryCount} issued {summary.data.missingExpiryCount === 1 ? 'policy has' : 'policies have'} no expiry date, so no renewal can open. Correct the policy to add it.
        </p>
      )}
      <div className="mb-5 flex flex-col gap-4">
        <div className="md:max-w-xs">
          <FilterChips label="Renewal view" variant="segmented" value={closed ? 'closed' : 'open'} onChange={(v) => switchView(v ?? 'open')}
            options={[{ value: 'open', label: 'Open' }, { value: 'closed', label: 'Closed' }]} />
        </div>
        <div className="flex gap-2">
          <SearchInput label="Search customer or policy" placeholder="Customer name or policy number" clearLabel="Clear renewal search"
            value={text} onChange={setText} onSearch={search} />
          <Button variant="secondary" size="lg" onClick={() => setFiltersOpen(true)} aria-label="Filters" className="relative md:h-11">
            <SlidersHorizontal className="size-4" />
            <span className="hidden md:inline">Filters</span>
            {extraFilters > 0 && <span className="absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full bg-brand text-[11px] text-brand-ink">{extraFilters}</span>}
          </Button>
        </div>
        {closed && (
          <FilterChips label="Outcome" value={result} onChange={(v) => set('result', v)} wrap
            options={[
              { value: undefined, label: 'All', count: counts?.all },
              ...RESULTS.map((v) => ({ value: v, label: RESULT_LABEL[v], count: counts?.[v] })),
            ]} />
        )}
        <ActiveFilters
          closed={closed}
          filters={filters}
          onRemove={(key) => set(key === 'status' ? 'bucket' : key, undefined)}
          onClear={clearSheetFilters}
        />
      </div>

      {list.isLoading ? (
        <PageSpinner />
      ) : list.error ? (
        <div className="flex flex-col items-start gap-3">
          <Alert>{problemMessage(list.error)}</Alert>
          <Button variant="secondary" onClick={() => void list.refetch()}>Try again</Button>
        </div>
      ) : !rows.length ? (
        closed ? (
          <EmptyState icon={Repeat} title="No closed renewals in this view">
            Try another outcome or closing date range.
          </EmptyState>
        ) : (
          <EmptyState icon={Repeat} title="No renewals in this view">
            Renewals open automatically as policies approach expiry. You can also open one from a policy.
          </EmptyState>
        )
      ) : (
        <>
          <p role="status" className="mb-3 text-sm text-muted">
            {list.data?.totalElements} {closed ? 'closed' : 'open'} {list.data?.totalElements === 1 ? 'renewal' : 'renewals'} · {closed ? 'latest first' : 'soonest expiry first'}
          </p>
          <div className="hidden overflow-x-auto rounded-xl border border-line xl:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line bg-rail text-muted">
                <tr>
                  {(closed ? ['Customer / policy', 'Insurance company / LOB', 'Expiry', 'Outcome', 'Closed', 'Assigned to', ''] : ['Customer / policy', 'Insurance company / LOB', 'Expiry', 'Status', 'Assigned to', '']).map((h, i) => (
                    <th key={i} scope="col" className="px-4 py-3 font-medium">{h || <span className="sr-only">Actions</span>}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => (
                  <tr key={r.id} className="cursor-pointer hover:bg-rail/60" onClick={() => open(r)}>
                    <td className="px-4 py-4">
                      <Link to={{ pathname: `/renewals/${r.id}`, search: params.toString() }} onClick={(e) => e.stopPropagation()} className="font-semibold hover:underline">
                        {r.customerName}
                      </Link>
                      <p className="text-muted">{r.policyNumber}</p>
                      {r.cancelledSuccessor && <p className="max-w-56 text-[13px] text-warn">{cancelledSuccessorNote(r)}</p>}
                    </td>
                    <td className="px-4 py-4">
                      <p>{r.insurerName}</p>
                      <p className="text-muted">
                        {LOB[r.lob] ?? r.lob}
                        {r.component !== 'POLICY' && ` · ${COMPONENT[r.component]}`}
                      </p>
                    </td>
                    {closed ? (
                      <>
                        <td className="whitespace-nowrap px-4 py-4">{plainDate(r.expiresOn)}</td>
                        <td className="px-4 py-4"><OutcomeCell r={r} /></td>
                        <td className="whitespace-nowrap px-4 py-4">
                          <p>{r.closedAt ? date(r.closedAt) : '—'}</p>
                          <p className="text-muted">{closedBy(r)}</p>
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="whitespace-nowrap px-4 py-4">
                          <p>{plainDate(r.expiresOn)}</p>
                          <ExpiryBadge item={r} />
                        </td>
                        <td className="px-4 py-4">
                          <p>{WORK_STATE[r.workState]}</p>
                          {(r.nextAction || r.followUpOn) && <p className="text-muted">{[r.nextAction, r.followUpOn && `by ${date(r.followUpOn)}`].filter(Boolean).join(' · ')}</p>}
                        </td>
                      </>
                    )}
                    <td className="px-4 py-4">{r.assigneeName ?? <span className="text-muted">Unassigned</span>}</td>
                    <td className="px-4 py-4" onClick={(e) => e.stopPropagation()}>{contact(r)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="divide-y divide-line xl:hidden">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-col gap-2 py-4">
                <div className="flex items-start justify-between gap-3">
                  <Link to={{ pathname: `/renewals/${r.id}`, search: params.toString() }} className="min-w-0">
                    <p className="font-semibold">{r.customerName}</p>
                    <p className="text-sm text-muted">{r.policyNumber}</p>
                    {r.cancelledSuccessor && <p className="text-[13px] text-warn">{cancelledSuccessorNote(r)}</p>}
                  </Link>
                  {closed ? <OutcomeBadge r={r} /> : <ExpiryBadge item={r} />}
                </div>
                <p className="text-sm text-muted">
                  {r.insurerName} · {LOB[r.lob] ?? r.lob}
                  {r.component !== 'POLICY' && ` · ${COMPONENT[r.component]}`} · {plainDate(r.expiresOn)}
                </p>
                {closed ? (
                  <>
                    <div className="text-sm"><OutcomeCell r={r} bare /></div>
                    <p className="text-sm">
                      Closed {r.closedAt ? date(r.closedAt) : '—'} {closedBy(r)} · {r.assigneeName ?? 'Unassigned'}
                    </p>
                  </>
                ) : (
                  <p className="text-sm">
                    {WORK_STATE[r.workState]}
                    {r.nextAction && ` · ${r.nextAction}`} · {r.assigneeName ?? 'Unassigned'}
                  </p>
                )}
                {contact(r)}
              </li>
            ))}
          </ul>
          {(list.data?.totalPages ?? 0) > 1 && (
            <div className="mt-5 flex items-center justify-between gap-3">
              <Button variant="secondary" disabled={page === 0} onClick={() => goToPage(page - 1)}>Previous</Button>
              <span className="text-sm text-muted">Page {page + 1} of {list.data?.totalPages}</span>
              <Button variant="secondary" disabled={page + 1 >= (list.data?.totalPages ?? 0)} onClick={() => goToPage(page + 1)}>Next</Button>
            </div>
          )}
        </>
      )}
      <RenewalFilterSheet
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        value={filters}
        closed={closed}
        onApply={applySheetFilters}
      />
      {can(PERMS.renewalWork) && <Outlet />}
    </>
  );
}

function ActiveFilters({ closed, filters, onRemove, onClear }: { closed: boolean; filters: RenewalFilterValues; onRemove: (key: keyof RenewalFilterValues) => void; onClear: () => void }) {
  const insurers = useInsurers();
  const renewalStatuses: Partial<Record<RenewalBucket, string>> = { OVERDUE: 'Expired', DUE_7: 'Next 7 Days', DUE_30: 'Next 30 Days', FOLLOW_UP_DUE: 'Follow-up due' };
  const chips: [keyof RenewalFilterValues, string, string][] = [];
  if (filters.lob) chips.push(['lob', 'LOB', LOB[filters.lob] ?? filters.lob]);
  if (filters.insurerId) chips.push(['insurerId', 'Insurance company', insurers.data?.find((i) => i.id === filters.insurerId)?.name ?? '…']);
  if (filters.policyStatus && !closed) chips.push(['policyStatus', 'Policy status', RENEWAL_POLICY_STATUS[filters.policyStatus]]);
  if (filters.who !== 'all') chips.push(['who', 'Assigned to', filters.who === 'me' ? 'Mine' : 'Unassigned']);
  if (filters.status !== 'ALL_OPEN' && !closed) chips.push(['status', 'Renewal status', renewalStatuses[filters.status] ?? filters.status]);
  if (filters.expiresFrom) chips.push(['expiresFrom', 'Renewal start', plainDate(filters.expiresFrom)]);
  if (filters.expiresTo) chips.push(['expiresTo', 'Renewal end', plainDate(filters.expiresTo)]);
  if (filters.closedFrom) chips.push(['closedFrom', 'Closed from', plainDate(filters.closedFrom)]);
  if (filters.closedTo) chips.push(['closedTo', 'Closed to', plainDate(filters.closedTo)]);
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
      <li>
        <button type="button" onClick={onClear} className="h-11 rounded-lg px-2 text-sm font-semibold text-brand hover:bg-brand-soft">
          Clear all
        </button>
      </li>
    </ul>
  );
}
