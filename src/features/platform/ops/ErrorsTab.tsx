import { Bug, SearchX } from 'lucide-react';
import { useCallback, useState } from 'react';
import { problemMessage } from '../../../lib/api';
import { Alert } from '../../../ui/Alert';
import { Badge } from '../../../ui/Badge';
import { Button } from '../../../ui/Button';
import { EmptyState } from '../../../ui/EmptyState';
import { FilterChips } from '../../../ui/FilterChips';
import { SearchInput } from '../../../ui/SearchInput';
import { Select } from '../../../ui/SelectField';
import { PageSpinner } from '../../../ui/Spinner';
import { ago, shortClass, useErrorInbox, useErrorRef, useErrorTenants, type ErrorPeriod, type StatusClass } from './errors/api';
import { ErrorGroupSheet } from './errors/ErrorGroupSheet';
import { OccurrenceCard } from './errors/OccurrenceCard';

/** 8 Crockford characters, dash and case optional; O, I and L read as 0, 1 and 1 (the server does the same). */
const REF_INPUT = /^[0-9A-Za-z]{4}[-\s]?[0-9A-Za-z]{4}$/;

/**
 * The error inbox: server errors captured across tenants, grouped by code, exception, route and status. Support pastes
 * the reference a user quoted to jump to that request.
 */
export function ErrorsTab() {
  const [period, setPeriod] = useState<ErrorPeriod>('24h');
  const [statusClass, setStatusClass] = useState<StatusClass>();
  const [tenantId, setTenantId] = useState<string>();
  const [refText, setRefText] = useState('');
  const [ref, setRef] = useState<string>();
  const [open, setOpen] = useState<{ fingerprint: string; period: ErrorPeriod; tenantId?: string }>();

  const inbox = useErrorInbox(period, tenantId, statusClass);
  const tenants = useErrorTenants('30d');
  const invalidRef = !!ref && !REF_INPUT.test(ref);
  const lookup = useErrorRef(invalidRef ? undefined : ref);
  const groups = inbox.data?.pages.flatMap((p) => p.groups) ?? [];
  const filtered = !!(tenantId || statusClass);
  const search = useCallback((value: string) => setRef(value || undefined), []);

  return (
    <div className="space-y-4">
      <section aria-label="Find a reference" className="space-y-3">
        <SearchInput label="Find a reference" placeholder="Paste a reference, e.g. 7F3K-21QX" clearLabel="Clear reference"
          value={refText} onChange={setRefText} onSearch={search} />
        {invalidRef ? (
          <Alert tone="info">A reference is 8 letters and digits, like 7F3K-21QX.</Alert>
        ) : ref && (
          lookup.isLoading ? <PageSpinner /> : lookup.error ? <Alert>{problemMessage(lookup.error)}</Alert> : lookup.data?.length ? (
            <div className="space-y-3">
              {lookup.data.map((o) => (
                <div key={o.id} className="space-y-2">
                  <OccurrenceCard occurrence={o} open />
                  <Button variant="ghost" onClick={() => setOpen({ fingerprint: o.fingerprint, period: '30d' })}>See all like this</Button>
                </div>
              ))}
            </div>
          ) : (
            <Alert tone="info">No error was recorded for this reference. It may have been a message about the user's input, or more than 30 days ago.</Alert>
          )
        )}
      </section>

      <section aria-label="Error filters" className="flex flex-col gap-3 rounded-xl border border-line bg-canvas p-3 lg:flex-row lg:items-center">
        <div className="min-w-0 shrink-0">
          <FilterChips label="Period" variant="segmented" value={period} onChange={(v) => setPeriod(v ?? '24h')}
            options={[{ value: '24h', label: '24 hours' }, { value: '7d', label: '7 days' }, { value: '30d', label: '30 days' }]} />
        </div>
        <FilterChips label="Status" value={statusClass} onChange={setStatusClass}
          options={[{ value: undefined, label: 'All' }, { value: '5xx', label: 'Server (5xx)' }, { value: '4xx', label: 'Conflicts (4xx)' }]} />
        <div className="min-w-0 lg:ml-auto lg:w-64">
          <label htmlFor="error-tenant" className="sr-only">Tenant</label>
          <Select<string> id="error-tenant" prefix="Tenant" value={tenantId ?? 'ALL'}
            options={[{ value: 'ALL', label: 'All tenants' }, ...(tenants.data ?? []).map((t) => ({ value: t.id, label: `${t.name} (${t.count})` }))]}
            onChange={(v) => setTenantId(!v || v === 'ALL' ? undefined : v)} />
        </div>
      </section>

      {inbox.isLoading ? (
        <PageSpinner />
      ) : inbox.error ? (
        <Alert>{problemMessage(inbox.error)} <Button variant="secondary" onClick={() => inbox.refetch()}>Try again</Button></Alert>
      ) : groups.length === 0 ? (
        <EmptyState icon={filtered ? SearchX : Bug} title={filtered ? 'No errors match' : 'No errors'}>
          {filtered ? 'Try another tenant or status, or a longer period.' : 'Nothing failed on the server in this period.'}
        </EmptyState>
      ) : (
        <ul aria-label="Error groups" className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-canvas">
          {groups.map((g) => (
            <li key={g.fingerprint}>
              <button type="button" onClick={() => setOpen({ fingerprint: g.fingerprint, period, tenantId })}
                className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-start gap-3 p-3 text-left hover:bg-rail/60">
                <span className="min-w-0 space-y-0.5">
                  <span className="flex flex-wrap items-center gap-2">
                    <Badge tone={g.status >= 500 ? 'danger' : 'warn'}>{g.status}</Badge>
                    <span className="font-semibold">{g.code}</span>
                    <span className="truncate font-mono text-xs text-muted">{shortClass(g.exceptionClass)}</span>
                  </span>
                  <span className="block truncate font-mono text-xs">{g.method} {g.route ?? '(no route matched)'}</span>
                  {g.lastMessage && <span className="block truncate text-sm text-muted">{g.lastMessage}</span>}
                </span>
                <span className="flex flex-col items-end gap-0.5 text-right text-sm">
                  <span className="font-semibold tabular-nums">{g.count}×</span>
                  <span className="whitespace-nowrap text-muted">{g.tenantCount} {g.tenantCount === 1 ? 'tenant' : 'tenants'}</span>
                  <span className="whitespace-nowrap text-muted">{ago(g.lastSeen)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {inbox.hasNextPage && (
        <div className="flex justify-center">
          <Button variant="secondary" onClick={() => inbox.fetchNextPage()} loading={inbox.isFetchingNextPage}>Show more</Button>
        </div>
      )}

      <ErrorGroupSheet fingerprint={open?.fingerprint} period={open?.period ?? period} tenantId={open?.tenantId}
        onClose={() => setOpen(undefined)} />
    </div>
  );
}
