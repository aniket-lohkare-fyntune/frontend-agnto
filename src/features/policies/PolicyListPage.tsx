import { ChevronRight, FilePlus2, Inbox, RefreshCw, Search, SlidersHorizontal, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Outlet, useLocation, useMatch, useNavigate, useSearchParams } from 'react-router';
import { problemMessage } from '../../lib/api';
import { PERMS, useAuth } from '../../lib/auth';
import { LOB, LOB_INFO, type Lob } from '../../lib/enums';
import { compact, compactMoney, date } from '../../lib/format';
import { Alert } from '../../ui/Alert';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { DateField } from '../../ui/DateField';
import { EmptyState } from '../../ui/EmptyState';
import { PageHeader } from '../../ui/PageHeader';
import { RowActions } from '../../ui/RowActions';
import { DEFAULT_PERIOD } from '../../lib/period';
import { PeriodSummary } from '../../ui/PeriodSummary';
import { SearchSelectField } from '../../ui/SearchSelect';
import { SelectField } from '../../ui/SelectField';
import { Sheet } from '../../ui/Sheet';
import { PageSpinner } from '../../ui/Spinner';
import { controlClass } from '../../ui/TextInput';
import { useInsurers } from '../platform/api';
import { usePolicyList, usePolicyStatusCounts, usePolicySummary } from './api';
import { BookPolicySheet } from './BookPolicySheet';
import { endorsementsBadge } from './endorsed';
import { PolicyStatusBadge } from './PolicyStatusBadge';
import type { RenewalPrefill } from '../renewals/types';
import type { PolicyFilters, PolicyListStatus, PolicySummary } from './types';
import { FilterChips } from '../../ui/FilterChips';
import { usePolicyRowActions } from './usePolicyRowActions';
import { productText } from '../cases/ProductName';

const KEYS: (keyof PolicyFilters)[] = ['q', 'status', 'lob', 'insurerId', 'coverEndsFrom', 'coverEndsTo'];

const STATUSES: PolicyListStatus[] = ['IN_FORCE', 'EXPIRED', 'LAPSED', 'CANCELLED'];

/** Search and filters live in the URL, so opening and closing a policy (a child route) keeps them, as do Back and links. */
function usePolicyFilters() {
  const [params, setParams] = useSearchParams();
  const filters = Object.fromEntries(KEYS.map((k) => [k, params.get(k) ?? undefined]).filter(([, v]) => v)) as PolicyFilters;
  // A hand-edited or stale link may carry a status that is not one of the four chips; ignore it.
  if (filters.status && !STATUSES.includes(filters.status)) delete filters.status;
  const setFilters = (next: PolicyFilters) => {
    const p = new URLSearchParams();
    for (const k of KEYS) if (next[k]) p.set(k, String(next[k]));
    setParams(p, { replace: true });
  };
  return { filters, setFilters, patch: (part: PolicyFilters) => setFilters({ ...filters, ...part }) };
}

/** `/policies`: find a policy by number, certificate, registration, customer name or mobile (S7.2). */
export function PolicyListPage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const { search, state, key } = useLocation();
  const openId = useMatch('/policies/:policyId')?.params.policyId;
  const { filters, setFilters, patch } = usePolicyFilters();
  const [q, setQ] = useState(filters.q ?? '');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [booking, setBooking] = useState(false);
  const [renewal, setRenewal] = useState<RenewalPrefill>();
  // Where a renewal booking returns on Back: the renewals list it came from, filters kept.
  const [renewalBack, setRenewalBack] = useState<{ pathname: string; search?: string }>();
  // "Create new → Book a policy" anywhere in the app lands here with the booking sheet open; a renewal brings its prefill.
  // The request is used once: Back from the booked policy must not open the sheet again.
  useEffect(() => {
    const asked = state as { book?: boolean; renewal?: RenewalPrefill; back?: { pathname: string; search?: string } } | null;
    if ((asked?.book || asked?.renewal) && can(PERMS.caseBook)) {
      setRenewal(asked?.renewal);
      setRenewalBack(asked?.back);
      setBooking(true);
      navigate({ pathname: '/policies', search }, { replace: true, state: null });
    }
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = usePolicyList(filters);
  const policies = list.data?.pages.flatMap((p) => p.content) ?? [];
  const total = list.data?.pages[0]?.totalElements;
  // KPI strip. Static tiles: the list also holds cancelled policies and has no document or booking-date filter.
  const summary = usePolicySummary(DEFAULT_PERIOD);
  const kpi = summary.data;
  const extraFilters = KEYS.filter((k) => k !== 'q' && k !== 'status' && filters[k]).length;
  // Status counts hold for the whole list only: with a search or another filter they would not match the rows.
  const statusCounts = usePolicyStatusCounts();
  const counted = !!statusCounts.data && !statusCounts.isPlaceholderData && !filters.q && extraFilters === 0;
  const countOf = (n: number | undefined) => (counted ? n : undefined);

  // The box writes to the URL after a pause; the URL (Back, a shared link) writes back to the box.
  const latest = useRef(filters);
  latest.current = filters;
  useEffect(() => {
    const t = setTimeout(() => {
      const next = q.trim() || undefined;
      if (next !== latest.current.q) setFilters({ ...latest.current, q: next });
    }, 300);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => setQ((cur) => (cur.trim() === (filters.q ?? '') ? cur : (filters.q ?? ''))), [filters.q]);

  const open = (id: string) => navigate({ pathname: `/policies/${id}`, search });

  return (
    <>
      <PageHeader
        title="Policies"
        subtitle={total !== undefined ? `${total} ${total === 1 ? 'policy' : 'policies'}` : undefined}
        actions={
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => list.refetch()} loading={list.isRefetching && !list.isFetchingNextPage} aria-label="Refresh the list" className="h-11">
              <RefreshCw className="size-4" /> <span className="hidden md:inline">Refresh</span>
            </Button>
            {can(PERMS.caseBook) && (
              <Button onClick={() => setBooking(true)} className="h-11">
                <FilePlus2 className="size-4" /> Book a policy
              </Button>
            )}
          </div>
        }
      />

      {summary.error && !kpi && (
        <div className="mb-5">
          <Alert>{problemMessage(summary.error)}</Alert>
        </div>
      )}
      {kpi && (
        <>
          <PeriodSummary
            items={[
              { value: kpi.booked, label: 'booked' },
              { value: compactMoney(kpi.grossPremium), label: 'gross premium' },
              { value: compactMoney(kpi.grossPremiumNew), label: 'new business' },
              { value: compactMoney(kpi.grossPremiumRenewal), label: 'renewals' },
            ]}
          />
          <p className="mb-3 text-sm text-muted">
            <span className="font-semibold tabular-nums text-ink">{kpi.inForce}</span> in force
          </p>
        </>
      )}

      <div className="sticky top-0 z-20 -mx-4 flex flex-col gap-3 bg-canvas/95 px-4 pb-3 backdrop-blur md:static md:mx-0 md:px-0">
        <div className="flex gap-2">
          <label className="relative flex-1">
            <span className="sr-only">Search policies</span>
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Policy, certificate, registration, name or mobile"
              className={controlClass(false, 'h-12 pl-9 md:h-11')}
            />
            {q && (
              <button type="button" onClick={() => setQ('')} aria-label="Clear search" className="absolute inset-y-0 right-0 grid w-11 place-items-center text-muted">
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
        <FilterChips
          label="Status"
          value={filters.status}
          onChange={(status) => patch({ status })}
          options={[
            { value: undefined, label: 'All', count: countOf(statusCounts.data?.all) },
            { value: 'IN_FORCE', label: 'In force', count: countOf(statusCounts.data?.inForce) },
            { value: 'EXPIRED', label: 'Expired', count: countOf(statusCounts.data?.expired) },
            { value: 'LAPSED', label: 'Lapsed', count: countOf(statusCounts.data?.lapsed) },
            { value: 'CANCELLED', label: 'Cancelled', count: countOf(statusCounts.data?.cancelled) },
          ] satisfies { value: PolicyListStatus | undefined; label: string; count?: number }[]}
        />
        <ActiveFilters filters={filters} onRemove={(k) => patch({ [k]: undefined })} onClear={() => setFilters({ q: filters.q, status: filters.status })} />
      </div>

      <div aria-live="polite" className="sr-only">
        {total !== undefined ? `${total} ${total === 1 ? 'policy' : 'policies'}` : ''}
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
      ) : policies.length === 0 ? (
        <EmptyState icon={Inbox} title={filters.q || extraFilters || filters.status ? 'No policies match' : 'No policies yet'}>
          {filters.q || extraFilters ? (
            'Check the number, or search by the customer’s name or mobile.'
          ) : filters.status ? (
            'No policies have this status. Pick All to see every policy.'
          ) : can(PERMS.caseBook) ? (
            <Button variant="ghost" onClick={() => setBooking(true)}>
              Book the first policy
            </Button>
          ) : (
            'Issued policies show up here.'
          )}
        </EmptyState>
      ) : (
        <>
          <ul className="md:hidden">
            {policies.map((p) => (
              <PolicyCard key={p.id} p={p} />
            ))}
          </ul>
          <div className="hidden md:block">
            <PolicyTable policies={policies} openId={openId} onOpen={open} />
          </div>
          <p className="pt-3 text-center text-sm text-muted">
            Showing {policies.length} of {total}
          </p>
          {list.hasNextPage && (
            <div className="flex justify-center pt-2">
              <Button variant="secondary" size="lg" onClick={() => list.fetchNextPage()} loading={list.isFetchingNextPage}>
                Show more
              </Button>
            </div>
          )}
        </>
      )}

      <PolicyFilterSheet open={filtersOpen} onClose={() => setFiltersOpen(false)} value={filters} onApply={(f) => setFilters({ ...f, q: filters.q, status: filters.status })} />
      {booking && (
        <BookPolicySheet
          renewal={renewal}
          onClose={() => {
            if (renewal) {
              navigate(renewalBack ?? '/renewals', { replace: true });
              return;
            }
            setBooking(false);
            setRenewal(undefined);
          }}
          onOpenPolicy={(id) => {
            setBooking(false);
            setRenewal(undefined);
            navigate({ pathname: `/policies/${id}`, search }, { replace: !!renewal });
          }}
        />
      )}
      <Outlet />
    </>
  );
}

/** Motor policies with a separate (usually longer) third-party period show its end too. */
const showTp = (p: PolicySummary) => !!p.tpCoverEndsOn && p.tpCoverEndsOn !== p.coverEndsOn;
const coverEndLine = (p: PolicySummary) =>
  showTp(p) ? `Cover ends ${date(p.coverEndsOn)} · TP ${date(p.tpCoverEndsOn)}` : `Cover ends ${date(p.coverEndsOn)}`;

/** "Endorsements 2 · 1 open": blue while one is open. Nothing for a policy that was never endorsed. */
function EndorsementTag({ p }: { p: PolicySummary }) {
  const text = endorsementsBadge(p.endorsementsApproved, p.endorsementsOpen);
  return text ? <Badge tone={p.endorsementsOpen ? 'brand' : 'neutral'}>{text}</Badge> : null;
}

const numberLine = (p: PolicySummary) => [p.policyNumber, p.certificateNumber ? `cert. ${p.certificateNumber}` : undefined].filter(Boolean).join(' · ');

/** Phone row: policy number, customer, LOB, insurer and cover end. */
function PolicyCard({ p }: { p: PolicySummary }) {
  const { search } = useLocation();
  const actions = usePolicyRowActions()(p).filter((a) => !a.hidden);
  return (
    <li className="flex items-center gap-1 border-b border-line last:border-0">
      <Link to={{ pathname: `/policies/${p.id}`, search }} className="flex min-h-16 min-w-0 flex-1 items-center gap-3 py-3.5 focus-visible:ring-2 focus-visible:ring-brand focus-visible:outline-none">
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold tabular-nums">{numberLine(p)}</p>
          <p className="mt-0.5 truncate">{p.proposerName ?? '—'}</p>
          <p className="mt-0.5 truncate text-sm text-muted">{[LOB[p.lob], p.insurerName, p.registrationNumber ?? p.insuredSummary].filter(Boolean).join(' · ')}</p>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-muted">
            <PolicyStatusBadge p={p} />
            {coverEndLine(p)}
          </p>
          {(p.endorsementsApproved || p.endorsementsOpen) ? <p className="mt-1"><EndorsementTag p={p} /></p> : null}
        </div>
        {!actions.length && <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden />}
      </Link>
      <RowActions actions={actions} label={`Policy ${p.policyNumber}`} />
    </li>
  );
}

const HEADERS = ['Policy', 'Customer', 'LOB', 'Insurer · product', 'Cover ends', 'Status', 'Owner'];

/** Desktop list: ↑/↓ move between rows, Enter (or a click) opens the policy; the rows are one roving tab stop. */
function PolicyTable({ policies, openId, onOpen }: { policies: PolicySummary[]; openId?: string; onOpen: (id: string) => void }) {
  const [active, setActive] = useState(0);
  const actions = usePolicyRowActions();
  const rows = useRef<(HTMLTableRowElement | null)[]>([]);
  useEffect(() => {
    if (active >= policies.length) setActive(Math.max(0, policies.length - 1));
  }, [policies.length, active]);
  const move = (to: number) => {
    const i = Math.max(0, Math.min(policies.length - 1, to));
    setActive(i);
    rows.current[i]?.focus();
  };
  const onKey = (e: KeyboardEvent, i: number, id: string) => {
    if (e.key === 'ArrowDown') move(i + 1);
    else if (e.key === 'ArrowUp') move(i - 1);
    else if (e.key === 'Enter' || e.key === ' ') onOpen(id);
    else return;
    e.preventDefault();
  };
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-[15px]" aria-describedby="policy-keys">
        <caption id="policy-keys" className="sr-only">
          Policies, most recently issued first. Use the up and down arrows to move between rows and Enter to open one.
        </caption>
        <thead className="bg-rail text-sm text-muted">
          <tr>
            {HEADERS.map((h) => (
              <th key={h} scope="col" className="whitespace-nowrap px-3 py-3 font-medium first:rounded-l-lg">
                {h}
              </th>
            ))}
            <th scope="col" className="w-14 rounded-r-lg px-2 py-3">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {policies.map((p, i) => (
            <tr
              key={p.id}
              ref={(el) => {
                rows.current[i] = el;
              }}
              tabIndex={i === active ? 0 : -1}
              aria-selected={p.id === openId}
              onClick={() => {
                setActive(i);
                onOpen(p.id);
              }}
              onFocus={() => setActive(i)}
              onKeyDown={(e) => onKey(e, i, p.id)}
              className={`cursor-pointer border-b border-line outline-none hover:bg-brand-soft/40 focus-visible:bg-brand-soft/60 focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-inset ${p.id === openId ? 'bg-brand-soft/50' : ''}`}
            >
              <td className="px-3 py-3">
                <p className="whitespace-nowrap font-semibold tabular-nums text-brand">{p.policyNumber}</p>
                {p.certificateNumber && <p className="text-[13px] text-muted">Certificate {p.certificateNumber}</p>}
                {(p.endorsementsApproved || p.endorsementsOpen) ? <p className="mt-1"><EndorsementTag p={p} /></p> : null}
              </td>
              <td className="max-w-48 px-3 py-3">
                <p className="truncate font-medium">{p.proposerName ?? '—'}</p>
                {p.registrationNumber && <p className="text-[13px] tabular-nums text-muted">{p.registrationNumber}</p>}
                {!p.registrationNumber && p.insuredSummary && <p className="truncate text-[13px] text-muted">{p.insuredSummary}</p>}
              </td>
              <td className="whitespace-nowrap px-3 py-3">{LOB[p.lob] ?? p.lob}</td>
              <td className="max-w-64 px-3 py-3">
                <p className="truncate">{p.insurerName}</p>
                <p className="truncate text-[13px] text-muted">{[productText(p.productName, p.productNameInCatalogue), p.variantName].filter(Boolean).join(' ')}</p>
              </td>
              <td className="whitespace-nowrap px-3 py-3 tabular-nums">
                <p>{date(p.coverEndsOn)}</p>
                {showTp(p) && <p className="text-[13px] text-muted">TP {date(p.tpCoverEndsOn)}</p>}
              </td>
              <td className="px-3 py-3">
                <PolicyStatusBadge p={p} />
              </td>
              <td className="max-w-40 truncate px-3 py-3 text-muted">{p.ownerName ?? '—'}</td>
              <td className="px-2 py-1.5 text-right">
                <RowActions actions={actions(p)} label={`Policy ${p.policyNumber}`} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ActiveFilters({ filters, onRemove, onClear }: { filters: PolicyFilters; onRemove: (k: keyof PolicyFilters) => void; onClear: () => void }) {
  const insurers = useInsurers();
  const chips: [keyof PolicyFilters, string, string][] = [];
  if (filters.lob) chips.push(['lob', 'LOB', LOB[filters.lob] ?? filters.lob]);
  if (filters.insurerId) chips.push(['insurerId', 'Insurer', insurers.data?.find((i) => i.id === filters.insurerId)?.name ?? '…']);
  if (filters.coverEndsFrom) chips.push(['coverEndsFrom', 'Ends from', date(filters.coverEndsFrom)]);
  if (filters.coverEndsTo) chips.push(['coverEndsTo', 'Ends by', date(filters.coverEndsTo)]);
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

/** LOB, insurer and "cover ends between"; the search stays on the page. */
function PolicyFilterSheet({ open, onClose, value, onApply }: { open: boolean; onClose: () => void; value: PolicyFilters; onApply: (f: PolicyFilters) => void }) {
  const insurers = useInsurers();
  const { control, handleSubmit, reset, getValues } = useForm<PolicyFilters>({ values: value });
  const insurerOptions = useMemo(() => (insurers.data ?? []).map((i) => ({ value: i.id, label: i.name })), [insurers.data]);
  const lobOptions = useMemo(() => (Object.keys(LOB) as Lob[]).filter((l) => LOB_INFO[l]?.casesEnabled).map((l) => ({ value: l, label: LOB[l] })), []);
  const apply = handleSubmit((v) => {
    onApply(compact({ ...v, q: undefined }));
    onClose();
  });
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Filter policies"
      footer={
        <div className="flex gap-3">
          <Button variant="secondary" size="lg" className="flex-1" onClick={() => reset({})}>
            Clear all
          </Button>
          <Button size="lg" className="flex-1" onClick={apply}>
            Show policies
          </Button>
        </div>
      }
    >
      <form onSubmit={apply} className="flex flex-col gap-6">
        <SelectField control={control} name="lob" label="Line of business" options={lobOptions} placeholder="Any" />
        <SearchSelectField control={control} name="insurerId" label="Insurer" options={insurerOptions} placeholder={insurers.isLoading ? 'Loading…' : 'Any insurer'} />
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-2 text-sm font-medium">Cover ends between</legend>
          <div className="grid grid-cols-2 gap-3">
            <DateField control={control} name="coverEndsFrom" label="From" />
            <DateField
              control={control}
              name="coverEndsTo"
              label="To"
              rules={{ validate: (v?: string) => !v || !getValues('coverEndsFrom') || v >= getValues('coverEndsFrom')! || 'Must be on or after the start' }}
            />
          </div>
        </fieldset>
      </form>
    </Sheet>
  );
}
