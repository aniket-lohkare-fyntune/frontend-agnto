import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Gauge } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { problemMessage } from '../../../lib/api';
import { TENANT_STATUS } from '../../../lib/enums';
import { bytesText, compactCount } from '../../../lib/format';
import { Alert } from '../../../ui/Alert';
import { Badge } from '../../../ui/Badge';
import { Button } from '../../../ui/Button';
import { EmptyState } from '../../../ui/EmptyState';
import { PageHeader } from '../../../ui/PageHeader';
import { SearchInput } from '../../../ui/SearchInput';
import { Select } from '../../../ui/SelectField';
import { PageSpinner } from '../../../ui/Spinner';
import { useIsDesktop } from '../../../ui/useIsDesktop';
import { CAP, capped } from '../reasons/model';
import { useTenantUsageList, type TenantUsageRow } from './api';
import { DEFAULT_SORT, SORT_LABEL, currentMonth, isMonth, monthLabel, monthOptions, searchRows, shiftMonth, sortRows, type SortDir, type SortKey } from './model';
import { TenantUsageSheet } from './TenantUsageSheet';

const COLUMNS: SortKey[] = ['readings', 'tokens', 'emails', 'sms', 'storage', 'staff', 'staffUsers', 'policies'];
const n = (v: number) => v.toLocaleString('en-IN');

/** The figure of a column as shown on the list. */
function cell(row: TenantUsageRow, key: SortKey): string {
  const u = row.usage;
  if (!u) return '—';
  switch (key) {
    case 'readings': return n(u.ocr.readings);
    case 'tokens': return compactCount(u.ocr.inputTokens + u.ocr.outputTokens);
    case 'emails': return n(u.emails.total);
    case 'sms': return n(u.sms.total);
    case 'storage': return bytesText(row.storageBytesTotal);
    case 'staff': return n(u.activity.activeStaff);
    case 'staffUsers': return n(row.staffUsers);
    case 'policies': return n(u.activity.policies);
  }
}

/** Platform usage: what each tenant used in a month. Counts and tokens only; tap a tenant for its months. */
export function UsagePage() {
  const [params, setParams] = useSearchParams();
  const now = currentMonth();
  const month = isMonth(params.get('month')) && params.get('month')! <= now ? params.get('month')! : now;
  const list = useTenantUsageList(month);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>(DEFAULT_SORT);
  const [all, setAll] = useState(false);
  const [selected, setSelected] = useState<TenantUsageRow | null>(null);
  const desktop = useIsDesktop();

  const setMonth = (next: string) => {
    if (!isMonth(next) || next > now) return;
    setParams((p) => {
      const copy = new URLSearchParams(p);
      if (next === now) copy.delete('month');
      else copy.set('month', next);
      return copy;
    }, { replace: true });
  };
  const rows = useMemo(() => sortRows(searchRows(list.data ?? [], query), sort.key, sort.dir), [list.data, query, sort]);
  const shown = capped(rows, all);
  const sortBy = (key: SortKey) => setSort((s) => (s.key === key ? { key, dir: s.dir === 'desc' ? 'asc' : 'desc' } : { key, dir: 'desc' }));

  return (
    <>
      <PageHeader title="Usage" subtitle="What each tenant used in a month: OCR readings and tokens, emails and SMS, storage and activity. Counts only." />
      <div className="flex flex-col gap-4">
        <section aria-label="Usage filters" className="flex flex-col gap-3 rounded-xl border border-line bg-canvas p-3">
          <div className="flex items-center gap-2">
            <Button variant="secondary" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}><ChevronLeft aria-hidden className="size-4" /></Button>
            <div className="min-w-0 flex-1 md:max-w-56">
              <Select<string> value={month} prefix="Month" options={monthOptions(now, month)} onChange={(v) => v && setMonth(v)} />
            </div>
            <Button variant="secondary" aria-label="Next month" disabled={month >= now} onClick={() => setMonth(shiftMonth(month, 1))}><ChevronRight aria-hidden className="size-4" /></Button>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <SearchInput label="Search tenants" placeholder="Search by name or tenant ID" clearLabel="Clear tenant search"
              value={search} onChange={setSearch} onSearch={(v) => { setQuery(v); setAll(false); }} />
            {!desktop && (
              <div className="flex w-full items-center gap-2">
                <div className="min-w-0 flex-1">
                  <Select<SortKey> value={sort.key} prefix="Sort by" options={COLUMNS.map((k) => ({ value: k, label: SORT_LABEL[k] }))}
                    onChange={(k) => k && setSort({ key: k, dir: 'desc' })} />
                </div>
                <Button variant="secondary" aria-label={sort.dir === 'desc' ? 'Highest first, tap for lowest first' : 'Lowest first, tap for highest first'}
                  onClick={() => setSort((s) => ({ ...s, dir: s.dir === 'desc' ? 'asc' : 'desc' }))}>
                  {sort.dir === 'desc' ? <ArrowDown aria-hidden className="size-4" /> : <ArrowUp aria-hidden className="size-4" />}
                </Button>
              </div>
            )}
          </div>
        </section>

        {list.isLoading ? (
          <PageSpinner />
        ) : list.error ? (
          <Alert>{problemMessage(list.error)} <Button variant="secondary" onClick={() => list.refetch()}>Try again</Button></Alert>
        ) : rows.length === 0 ? (
          <EmptyState icon={Gauge} title={(list.data ?? []).length === 0 ? 'No tenants yet' : 'No tenants match'}>
            {(list.data ?? []).length === 0 ? 'Usage appears once a tenant is onboarded.' : 'Try another search.'}
          </EmptyState>
        ) : (
          <>
            <p role="status" className="text-sm text-muted">
              {list.isPlaceholderData
                ? `Loading ${monthLabel(month, true)} · the figures below are still the previous month's`
                : `${monthLabel(month, true)} · showing ${shown.length} of ${rows.length} · by ${SORT_LABEL[sort.key].toLowerCase().replace('ocr', 'OCR').replace('sms', 'SMS')}, ${sort.dir === 'desc' ? 'highest' : 'lowest'} first${list.isFetching ? ' · updating' : ''}`}
            </p>
            <div className={list.isPlaceholderData ? 'opacity-50' : undefined} aria-busy={list.isPlaceholderData}>
              {desktop ? (
                <UsageTable rows={shown} sort={sort} onSort={sortBy} onOpen={setSelected} />
              ) : (
                <ul aria-label="Tenants" className="flex flex-col gap-3">
                  {shown.map((t) => <li key={t.tenantId}><UsageCard row={t} onOpen={setSelected} /></li>)}
                </ul>
              )}
            </div>
            {rows.length > shown.length && (
              <div className="flex justify-center"><Button variant="secondary" onClick={() => setAll(true)}>Show all {rows.length}</Button></div>
            )}
            {all && rows.length > CAP && (
              <div className="flex justify-center"><Button variant="ghost" onClick={() => setAll(false)}>Show fewer</Button></div>
            )}
          </>
        )}
      </div>

      {selected && <TenantUsageSheet tenant={selected} month={month} onClose={() => setSelected(null)} />}
    </>
  );
}

function UsageTable({ rows, sort, onSort, onOpen }: {
  rows: TenantUsageRow[]; sort: { key: SortKey; dir: SortDir }; onSort: (key: SortKey) => void; onOpen: (row: TenantUsageRow) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-canvas">
      <table className="w-full text-left text-[15px]">
        <caption className="sr-only">Tenant usage for the month. Press a column heading to sort by it.</caption>
        <thead className="bg-rail text-sm text-muted">
          <tr>
            <th scope="col" className="px-3 py-3 font-medium">Tenant</th>
            {COLUMNS.map((k) => {
              const Icon = sort.key !== k ? ArrowUpDown : sort.dir === 'desc' ? ArrowDown : ArrowUp;
              return (
                <th key={k} scope="col" aria-sort={sort.key !== k ? 'none' : sort.dir === 'desc' ? 'descending' : 'ascending'}
                  className="whitespace-nowrap px-3 py-3 text-right font-medium">
                  <button type="button" onClick={() => onSort(k)}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded hover:text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">
                    {SORT_LABEL[k]} <Icon aria-hidden className={`size-4 ${sort.key === k ? 'text-brand' : ''}`} />
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((t) => (
            <tr key={t.tenantId} className="hover:bg-rail/60">
              <td className="max-w-64 px-3 py-2">
                <button type="button" onClick={() => onOpen(t)} className="block w-full min-w-0 text-left">
                  <span className="block truncate font-semibold">{t.name}</span>
                  <span className="block truncate text-sm text-muted">{t.code}{t.status !== 'ACTIVE' ? ` · ${TENANT_STATUS[t.status] ?? t.status}` : ''}</span>
                </button>
              </td>
              {t.unavailable ? (
                <td colSpan={COLUMNS.length} className="px-3 py-2 text-right"><Badge tone="warn">Could not read</Badge></td>
              ) : COLUMNS.map((k) => <td key={k} className="whitespace-nowrap px-3 py-2 text-right tabular-nums">{cell(t, k)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function UsageCard({ row, onOpen }: { row: TenantUsageRow; onOpen: (row: TenantUsageRow) => void }) {
  return (
    <button type="button" onClick={() => onOpen(row)} className="w-full rounded-xl border border-line bg-canvas p-3 text-left hover:bg-rail/60">
      <span className="flex items-start justify-between gap-2">
        <span className="min-w-0">
          <span className="block truncate font-semibold">{row.name}</span>
          <span className="block truncate text-sm text-muted">{row.code}{row.status !== 'ACTIVE' ? ` · ${TENANT_STATUS[row.status] ?? row.status}` : ''}</span>
        </span>
        {row.unavailable && <Badge tone="warn">Could not read</Badge>}
      </span>
      {!row.unavailable && (
        <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
          {COLUMNS.map((k) => (
            <div key={k} className="flex items-baseline justify-between gap-2">
              <dt className="text-muted">{SORT_LABEL[k]}</dt>
              <dd className="font-medium tabular-nums">{cell(row, k)}</dd>
            </div>
          ))}
        </dl>
      )}
    </button>
  );
}
