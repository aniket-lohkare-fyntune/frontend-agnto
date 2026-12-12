import { HeartPulse } from 'lucide-react';
import { useMemo, useState } from 'react';
import { problemMessage } from '../../../lib/api';
import { TENANT_STATUS } from '../../../lib/enums';
import { date } from '../../../lib/format';
import { Alert } from '../../../ui/Alert';
import { Badge } from '../../../ui/Badge';
import { Button } from '../../../ui/Button';
import { EmptyState } from '../../../ui/EmptyState';
import { FilterChips } from '../../../ui/FilterChips';
import { SearchInput } from '../../../ui/SearchInput';
import { PageSpinner } from '../../../ui/Spinner';
import { useTenantHealthList, type TenantHealthRow } from './health/api';
import { TenantHealthSheet } from './health/TenantHealthSheet';

const PAGE = 30;

type Filter = 'CRITICAL' | 'FAILING' | 'HEALTHY';

const matches = (t: TenantHealthRow, filter?: Filter) =>
  filter === 'CRITICAL' ? t.criticalChecks > 0 || t.unavailable
    : filter === 'FAILING' ? t.failingChecks > 0 || t.unavailable
      : filter === 'HEALTHY' ? !t.unavailable && t.failingChecks === 0
        : true;

function HealthBadge({ tenant }: { tenant: TenantHealthRow }) {
  if (tenant.unavailable) return <Badge>Unavailable</Badge>;
  if (tenant.failingChecks === 0) return <Badge tone="success">Healthy</Badge>;
  return (
    <Badge tone={tenant.criticalChecks > 0 ? 'danger' : 'warn'}>
      {tenant.failingChecks} failing{tenant.criticalChecks > 0 ? ` · ${tenant.criticalChecks} critical` : ''}
    </Badge>
  );
}

/** Tenant data health: every tenant worst first; tap one for its checks, migration and activity. */
export function DataHealthTab() {
  const list = useTenantHealthList();
  const [filter, setFilter] = useState<Filter>();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [selected, setSelected] = useState<TenantHealthRow | null>(null);
  const all = useMemo(() => list.data ?? [], [list.data]);
  const searched = useMemo(() => {
    const q = query.toLowerCase();
    return q ? all.filter((t) => t.name.toLowerCase().includes(q) || t.code.toLowerCase().includes(q)) : all;
  }, [all, query]);
  const rows = searched.filter((t) => matches(t, filter));
  const pick = (f?: Filter) => { setFilter(f); setLimit(PAGE); };

  return (
    <div className="flex flex-col gap-4">
      <section aria-label="Data health filters" className="overflow-hidden rounded-xl border border-line bg-canvas">
        <div className="border-b border-line px-3">
          <FilterChips
            label="Health"
            variant="underline"
            value={filter}
            onChange={pick}
            options={[
              { value: undefined, label: 'All', count: searched.length },
              { value: 'CRITICAL', label: 'Critical', count: searched.filter((t) => matches(t, 'CRITICAL')).length, tone: 'danger' },
              { value: 'FAILING', label: 'Failing', count: searched.filter((t) => matches(t, 'FAILING')).length, tone: 'warn' },
              { value: 'HEALTHY', label: 'Healthy', count: searched.filter((t) => matches(t, 'HEALTHY')).length },
            ]}
          />
        </div>
        <div className="flex items-center gap-3 p-3">
          <SearchInput label="Search tenants" placeholder="Search by name or tenant ID" clearLabel="Clear tenant search"
            value={search} onChange={setSearch} onSearch={(v) => { setQuery(v); setLimit(PAGE); }} />
          <Button variant="secondary" onClick={() => list.refetch()} loading={list.isFetching && !list.isLoading}>Recheck</Button>
        </div>
      </section>

      {list.isLoading ? (
        <PageSpinner />
      ) : list.error ? (
        <Alert>{problemMessage(list.error)} <Button variant="secondary" onClick={() => list.refetch()}>Try again</Button></Alert>
      ) : rows.length === 0 ? (
        <EmptyState icon={HeartPulse} title={all.length === 0 ? 'No tenants yet' : 'No tenants match'}>
          {all.length === 0 ? 'Data health appears once a tenant is onboarded.' : 'Try another search or filter.'}
        </EmptyState>
      ) : (
        <>
          <p role="status" className="text-sm text-muted">Showing {Math.min(limit, rows.length)} of {rows.length} · worst first</p>
          <ul aria-label="Tenants" className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-canvas">
            {rows.slice(0, limit).map((t) => (
              <li key={t.tenantId}>
                <button type="button" onClick={() => setSelected(t)}
                  className="flex w-full items-center gap-3 px-3 py-3 text-left hover:bg-rail/60">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{t.name}</span>
                    <span className="block truncate text-sm text-muted">
                      {t.code}{t.status !== 'ACTIVE' ? ` · ${TENANT_STATUS[t.status] ?? t.status}` : ''}
                      {!t.unavailable && <> · {t.policies.toLocaleString('en-IN')} policies · {t.activeUsers7d} active this week</>}
                    </span>
                    {!t.unavailable && (
                      <span className="block truncate text-[13px] text-muted">
                        Last staff sign-in {t.lastStaffSignInAt ? date(t.lastStaffSignInAt) : 'never'}
                      </span>
                    )}
                  </span>
                  <HealthBadge tenant={t} />
                </button>
              </li>
            ))}
          </ul>
          {rows.length > limit && (
            <div className="flex justify-center">
              <Button variant="secondary" onClick={() => setLimit((l) => l + PAGE)}>Show more</Button>
            </div>
          )}
        </>
      )}

      {selected && <TenantHealthSheet tenant={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}
