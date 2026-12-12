import { Building2, Plus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { problemMessage } from '../../lib/api';
import { PERMS, useAuth } from '../../lib/auth';
import { PRODUCT, TENANT_STATUS, TENANT_TYPE, optionsOf, type Product, type TenantStatus, type TenantType } from '../../lib/enums';
import { date } from '../../lib/format';
import { Alert } from '../../ui/Alert';
import { Avatar } from '../../ui/Avatar';
import { Badge } from '../../ui/Badge';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { FilterChips } from '../../ui/FilterChips';
import { PageHeader } from '../../ui/PageHeader';
import { PageSpinner } from '../../ui/Spinner';
import { SearchInput } from '../../ui/SearchInput';
import { Select } from '../../ui/SelectField';
import { useTenantCounts, useTenants, type Tenant } from './api';
import { OnboardTenantForm } from './OnboardTenantForm';
import { TenantRowActions } from './TenantRowActions';
import { TenantSheet, tenantTone } from './TenantSheet';

export function TenantsPage() {
  const { can } = useAuth();
  const [status, setStatus] = useState<TenantStatus>();
  const [product, setProduct] = useState<Product>();
  const [type, setType] = useState<TenantType>();
  const [search, setSearch] = useState('');
  const [name, setName] = useState('');
  const [onboarding, setOnboarding] = useState(false);
  const [selected, setSelected] = useState<{ tenant: Tenant; suspend?: boolean } | null>(null);
  const tenants = useTenants(status, product, name, type);
  const counts = useTenantCounts(product, name, type);
  const list = tenants.data?.pages.flatMap((p) => p.content) ?? [];
  const total = tenants.data?.pages[0]?.totalElements;
  const filtered = !!(status || product || type || name || search);
  useEffect(() => { document.title = 'Tenants — brocore'; }, []);
  const clearFilters = () => { setStatus(undefined); setProduct(undefined); setType(undefined); setSearch(''); setName(''); };

  return (
    <>
      <PageHeader
        title="Tenants"
        subtitle={total == null ? 'Organisations running on brocore and Agento' : `${total} ${total === 1 ? 'organisation' : 'organisations'}`}
        actions={
          can(PERMS.tenantOnboard) && (
            <Button onClick={() => setOnboarding(true)}>
              <Plus className="size-4" /> Onboard tenant
            </Button>
          )
        }
      />

      <section aria-label="Tenant filters" className="mb-4 overflow-hidden rounded-xl border border-line bg-canvas">
        <div className="border-b border-line px-3">
          <FilterChips
            label="Status"
            variant="underline"
            value={status}
            onChange={setStatus}
            options={[
              { value: undefined, label: 'All', count: counts[0].data },
              { value: 'PENDING_ACTIVATION', label: TENANT_STATUS.PENDING_ACTIVATION, count: counts[1].data },
              { value: 'ACTIVE', label: TENANT_STATUS.ACTIVE, count: counts[2].data },
              { value: 'SUSPENDED', label: TENANT_STATUS.SUSPENDED, count: counts[3].data },
            ]}
          />
        </div>
        <div className="flex flex-col gap-3 p-3 lg:flex-row lg:items-center">
          <SearchInput label="Search tenants" placeholder="Search by name or tenant ID" clearLabel="Clear tenant search"
            value={search} onChange={setSearch} onSearch={setName} />
          <div className="min-w-0 shrink-0">
            <FilterChips
              label="Product"
              variant="segmented"
              value={product}
              onChange={setProduct}
              options={[
                { value: undefined, label: 'All products' },
                { value: 'BROCORE', label: PRODUCT.BROCORE },
                { value: 'AGENTO', label: PRODUCT.AGENTO },
              ]}
            />
          </div>
          <div className="relative shrink-0 lg:w-48">
            <label htmlFor="tenant-type" className="sr-only">Tenant type</label>
            <Select<TenantType | 'ALL'> id="tenant-type" prefix="Type" value={type ?? 'ALL'}
              options={[{ value: 'ALL', label: 'All types' }, ...optionsOf(TENANT_TYPE).filter(o => o.value !== 'PLATFORM')]}
              onChange={v => setType(v === 'ALL' ? undefined : v ?? undefined)} />
          </div>
        </div>
      </section>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
        <span role="status">{tenants.isLoading ? 'Loading tenants…' : tenants.error ? 'Tenants unavailable' : `Showing ${list.length} of ${total ?? 0}`}</span>
        <span className="flex items-center gap-3">
          {filtered && <Button variant="ghost" onClick={clearFilters}>Clear filters</Button>}
          <span>Sorted by: Newest first</span>
        </span>
      </div>

      {tenants.isLoading ? (
        <PageSpinner />
      ) : tenants.error ? (
        <Alert>{problemMessage(tenants.error)} <Button variant="secondary" onClick={() => tenants.refetch()}>Try again</Button></Alert>
      ) : list.length === 0 ? (
        <EmptyState icon={Building2} title={filtered ? 'No tenants match' : 'No tenants yet'}>
          {filtered ? 'Try another search or clear a filter to see more.' : 'Onboard the first organisation; its contact gets an activation link by email.'}
        </EmptyState>
      ) : (
        <ul aria-label="Tenants" className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-canvas">
          {list.map((t) => (
            <li key={t.id} className="flex items-center hover:bg-rail/60">
              <button type="button" onClick={() => setSelected({ tenant: t })} className="grid min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)_8.5rem] items-center gap-3 py-3 pl-3 text-left md:grid-cols-[auto_minmax(0,1fr)_11rem_8.5rem]">
                {t.logoUrl ? (
                  <img src={t.logoUrl} alt="" className="size-9 shrink-0 rounded-full border border-line bg-white object-contain p-1" />
                ) : (
                  <Avatar name={t.legalName} size="sm" bordered />
                )}
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{t.legalName}</span>
                  <span className="block truncate text-sm text-muted">
                    {t.code} · {TENANT_TYPE[t.type]} on {PRODUCT[t.product]}
                  </span>
                </span>
                <span className="hidden whitespace-nowrap text-right text-sm text-muted md:block">Onboarded {date(t.createdAt)}</span>
                <Badge className="h-7 w-full justify-center" tone={tenantTone(t.status)}><span className="text-xs">{TENANT_STATUS[t.status]}</span></Badge>
              </button>
              <span className="grid w-12 shrink-0 place-items-center">
                <TenantRowActions tenant={t} onSuspend={() => setSelected({ tenant: t, suspend: true })} />
              </span>
            </li>
          ))}
        </ul>
      )}
      {tenants.hasNextPage && (
        <div className="flex justify-center pt-4">
          <Button variant="secondary" onClick={() => tenants.fetchNextPage()} loading={tenants.isFetchingNextPage}>
            Show more
          </Button>
        </div>
      )}

      {onboarding && <OnboardTenantForm onClose={() => setOnboarding(false)} />}
      {selected && <TenantSheet tenant={selected.tenant} startSuspending={selected.suspend} onClose={() => setSelected(null)} />}
    </>
  );
}
