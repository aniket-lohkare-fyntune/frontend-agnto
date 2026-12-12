import { SlidersHorizontal } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { problemMessage } from '../../lib/api';
import { PERMS, useAuth } from '../../lib/auth';
import { LOB, LOB_INFO, type Lob } from '../../lib/enums';
import { moneyText, plainDate } from '../../lib/format';
import { Alert } from '../../ui/Alert';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { todayIso } from '../../ui/DateField';
import { Field } from '../../ui/Field';
import { FilterChips } from '../../ui/FilterChips';
import { SearchSelect } from '../../ui/SearchSelect';
import type { Option } from '../../ui/SelectField';
import { Sheet } from '../../ui/Sheet';
import { PageSpinner } from '../../ui/Spinner';
import { PaymentsPanel } from '../payments/PaymentsPanel';
import { periodLabel, periodStart } from '../performance/grain';
import { PolicyStatusBadge } from '../policies/PolicyStatusBadge';
import type { PolicyListStatus } from '../policies/types';
import { useCustomerPolicies, type CustomerPolicyFilters, type PolicyRow } from './api';
import { PageControls } from './CustomerControls';

const ROLE_LABELS: Record<string, string> = { PROPOSER: 'Proposer', INSURED: 'Insured', NOMINEE: 'Nominee', APPOINTEE: 'Appointee' };

/** Issue financial years offered by the filter: the current one back to FY 2000-01. */
const FIRST_FY = 2000;

export function CustomerPoliciesTab({ id }: { id: string }) {
  const { can } = useAuth();
  const [filters, setFilters] = useState<CustomerPolicyFilters>({});
  const [filtersOpen, setFiltersOpen] = useState(false);
  if (!can(PERMS.policyRead)) return <CustomerPolicies id={id} />;

  const resultsKey = JSON.stringify([filters.lob, filters.fy, filters.status]);
  const extraFilters = [filters.lob, filters.fy].filter((value) => value != null).length;

  return <>
    <div className="mb-4 flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <FilterChips
          label="Status"
          value={filters.status}
          onChange={(status) => setFilters((previous) => ({ ...previous, status }))}
          options={[
            { value: undefined, label: 'All' },
            { value: 'IN_FORCE', label: 'In force' },
            { value: 'EXPIRED', label: 'Expired' },
            { value: 'LAPSED', label: 'Lapsed' },
            { value: 'CANCELLED', label: 'Cancelled' },
          ] satisfies { value: PolicyListStatus | undefined; label: string }[]}
        />
        <Button variant="secondary" size="lg" onClick={() => setFiltersOpen(true)} aria-label="Filters" className="relative ml-auto shrink-0 md:h-11">
          <SlidersHorizontal className="size-4" />
          <span className="hidden md:inline">Filters</span>
          {extraFilters > 0 && <span className="absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full bg-brand text-[11px] text-brand-ink">{extraFilters}</span>}
        </Button>
      </div>
    </div>
    <CustomerPolicyFilterSheet
      open={filtersOpen}
      value={filters}
      onClose={() => setFiltersOpen(false)}
      onApply={(picked) => setFilters((previous) => ({ ...picked, status: previous.status }))}
    />
    <CustomerPolicies key={`${resultsKey}-own`} id={id} filters={filters} />
    <section className="mt-6 border-t border-line pt-4">
      <h2 className="font-semibold">Other policy roles</h2>
      <p className="mt-1 text-sm text-muted">Nominee and appointee associations, separate from the insured portfolio.</p>
      <CustomerPolicies key={`${resultsKey}-other`} id={id} otherRoles filters={filters} />
    </section>
  </>;
}

/** Line of business and issue financial year; status stays on the chips. */
function CustomerPolicyFilterSheet({ open, value, onClose, onApply }: {
  open: boolean;
  value: CustomerPolicyFilters;
  onClose: () => void;
  onApply: (filters: Pick<CustomerPolicyFilters, 'lob' | 'fy'>) => void;
}) {
  const [draft, setDraft] = useState<Pick<CustomerPolicyFilters, 'lob' | 'fy'>>({});
  useEffect(() => {
    if (open) setDraft({ lob: value.lob, fy: value.fy });
  }, [open, value.lob, value.fy]);
  const lobOptions = useMemo(() => (Object.keys(LOB) as Lob[]).filter((l) => LOB_INFO[l]?.casesEnabled).map((l) => ({ value: l, label: LOB[l] })), []);
  const fyOptions = useMemo<Option<string>[]>(() => {
    const current = Number(periodStart('FY', todayIso()).slice(0, 4));
    return Array.from({ length: current - FIRST_FY + 1 }, (_, index) => {
      const year = current - index;
      return { value: String(year), label: periodLabel('FY', `${year}-04-01`) };
    });
  }, []);

  const apply = (picked: Pick<CustomerPolicyFilters, 'lob' | 'fy'>) => {
    onApply(picked);
    onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Filter policies"
      narrow
      footer={
        <div className="flex gap-3">
          <Button variant="secondary" size="lg" className="flex-1" onClick={() => apply({})}>Clear all</Button>
          <Button size="lg" className="flex-1" onClick={() => apply(draft)}>Show policies</Button>
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        <Field label="Line of business" htmlFor="customer-policy-lob">
          <SearchSelect<Lob> id="customer-policy-lob" value={draft.lob ?? null} placeholder="All lines of business" clearable
            options={lobOptions} onChange={(lob) => setDraft((previous) => ({ ...previous, lob: lob ?? undefined }))} />
        </Field>
        <Field label="Issue financial year" htmlFor="customer-policy-fy">
          <SearchSelect id="customer-policy-fy" value={draft.fy?.toString() ?? null} placeholder="All financial years" clearable
            options={fyOptions} onChange={(fy) => setDraft((previous) => ({ ...previous, fy: fy ? Number(fy) : undefined }))} />
        </Field>
      </div>
    </Sheet>
  );
}

export function CustomerPolicies({ id, otherRoles = false, filters }: { id: string; otherRoles?: boolean; filters?: CustomerPolicyFilters }) {
  const { can } = useAuth();
  const [page, setPage] = useState(0);
  const query = useCustomerPolicies(id, otherRoles, page, can(PERMS.policyRead), filters);
  if (!can(PERMS.policyRead)) return <p className="text-sm text-muted">Policy access is required to view this portfolio.</p>;
  if (query.isLoading) return <PageSpinner />;
  if (query.error) return <Alert>{problemMessage(query.error)} <Button variant="secondary" onClick={() => query.refetch()}>Try again</Button></Alert>;
  const rows = query.data?.content ?? [];
  return <div>
    {!rows.length && <p className="py-6 text-sm text-muted">{filters?.lob || filters?.fy || filters?.status
      ? 'No policies match the selected filters.'
      : otherRoles ? 'No nominee or appointee associations.' : 'No proposer or insured policies for this customer.'}</p>}
    <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{rows.map(row => <PolicyCard key={row.policy.id} row={row} />)}</ul>
    {query.data && <PageControls {...query.data} page={page} onChange={setPage} />}
  </div>;
}

function PolicyCard({ row }: { row: PolicyRow }) {
  const { policy: p, roles, nextPremiumDueOn, nextPremiumDueAmount, lastPremiumPaidOn, allPremiumDuesSettled, overdueCount = 0, overdueSince } = row;
  const [open, setOpen] = useState(false);
  return (
    <li className="flex h-full min-w-0 flex-col rounded-xl border border-line bg-card focus-within:border-brand/50">
      <Link to={`/policies/${p.id}`} aria-label={p.policyNumber} className="flex flex-1 flex-col rounded-t-xl p-4 transition-colors hover:bg-brand-soft/30 focus-visible:outline-2 focus-visible:outline-brand">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="break-words font-semibold text-brand">{p.policyNumber}{p.certificateNumber ? <span className="font-normal text-muted"> / {p.certificateNumber}</span> : ''}</p>
            <p className="mt-0.5 text-sm text-muted">{p.insurerName ?? 'Insurer unavailable'}</p>
          </div>
          <span className="shrink-0"><PolicyStatusBadge p={p} /></span>
        </div>
        <p className="mt-2 text-sm">{p.productName ?? LOB[p.lob]}{p.variantName ? ` · ${p.variantName}` : ''}</p>
        {!!roles.length && <div className="mt-2 flex flex-wrap gap-1">{roles.map(role => <Badge key={role} tone="brand">{ROLE_LABELS[role] ?? role}</Badge>)}</div>}
        <dl className="mt-auto grid grid-cols-2 gap-3 pt-4 text-sm">
          <div><dt className="text-[13px] text-muted">Cover starts</dt><dd className="mt-0.5 font-medium">{p.coverStartsOn ? plainDate(p.coverStartsOn) : '—'}</dd></div>
          <div><dt className="text-[13px] text-muted">Cover ends</dt><dd className="mt-0.5 font-medium">{p.coverEndsOn ? plainDate(p.coverEndsOn) : '—'}</dd></div>
        </dl>
      </Link>
      <div className="mx-4 border-t border-line pb-4 text-sm">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[13px] font-medium text-muted">Payments</p>
          <Button variant="ghost" className="-mr-2 min-h-11 px-2 text-[13px]"
            aria-label={`View payments for ${p.policyNumber}`} onClick={() => setOpen(true)}>
            View payments
          </Button>
        </div>
        {lastPremiumPaidOn && <p>Last payment <strong>{plainDate(lastPremiumPaidOn)}</strong></p>}
        {nextPremiumDueOn ? (
          <p>
            {nextPremiumDueOn === todayIso() ? 'Due today' : 'Next payment'} <strong>{plainDate(nextPremiumDueOn)}</strong>
            {nextPremiumDueAmount != null && <> · <strong>{moneyText(String(nextPremiumDueAmount))}</strong></>}
          </p>
        ) : allPremiumDuesSettled ? (
          <p className="font-medium text-stage-done">All instalments paid</p>
        ) : (
          <p className="text-muted">No upcoming instalments</p>
        )}
        {overdueCount > 0 && (
          <p className="mt-1 font-medium text-danger">
            {overdueCount} payment{overdueCount === 1 ? '' : 's'} overdue
            {overdueSince && <span className="font-normal"> · since {plainDate(overdueSince)}</span>}
          </p>
        )}
      </div>
      {open && (
        <Sheet open onClose={() => setOpen(false)} title={`Payments · ${p.policyNumber}`} wide>
          <PaymentsPanel caseId={p.id} label={`policy ${p.policyNumber}`} variant="portfolio" />
        </Sheet>
      )}
    </li>
  );
}
