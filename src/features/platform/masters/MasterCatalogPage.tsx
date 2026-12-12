import { ArrowRight, Search, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router';
import { problemMessage } from '../../../lib/api';
import { LOB } from '../../../lib/enums';
import { Alert } from '../../../ui/Alert';
import { Badge } from '../../../ui/Badge';
import { Button } from '../../../ui/Button';
import { DirectorySection } from '../../../ui/Directory';
import { EmptyState } from '../../../ui/EmptyState';
import { FilterChips } from '../../../ui/FilterChips';
import { SearchSelect } from '../../../ui/SearchSelect';
import { PageSpinner } from '../../../ui/Spinner';
import { TextInput } from '../../../ui/TextInput';
import { MASTER_PAGES, masterCount, type MasterDefinition } from './catalog';
import { useMasterRows, useMasterSummary, type MasterEntry } from './api';
import { MasterSyncButton, MasterSyncStatus } from './MasterSync';

export function MasterCatalogPage() {
  const { master } = useParams();
  const definition = MASTER_PAGES.find((entry) => entry.slug === master);
  return definition ? <Catalog key={definition.kind} definition={definition} /> : <Navigate to="/platform/masters" replace />;
}
const VEHICLE_CATEGORIES = ['PRIVATE_CAR', 'TWO_WHEELER', 'GOODS_CARRYING_VEHICLE', 'PASSENGER_CARRYING_VEHICLE', 'MISC_VEHICLE'] as const;

function Catalog({ definition }: { definition: MasterDefinition }) {
  const state = useMasterSummary();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const [draft, setDraft] = useState(q);
  const [composing, setComposing] = useState(false);
  const searchInput = useRef<HTMLInputElement>(null);
  const page = Math.max(0, Number.parseInt(params.get('page') ?? '0', 10) || 0);
  const lob = params.get('lob') ?? undefined;
  const status = params.get('status') ?? undefined;
  const parent = params.get('parent') ?? undefined;
  const rows = useMasterRows(definition.kind, { q, page, lob, status, parent });
  const filtering = !!(q || lob || status || parent);
  useEffect(() => { setDraft(q); }, [q]);
  useEffect(() => {
    if (draft === q || composing) return;
    const timeout = window.setTimeout(() => setParams((previous) => {
      const next = new URLSearchParams(previous);
      if (draft.trim()) next.set('q', draft.trim()); else next.delete('q');
      next.delete('page'); return next;
    }, { replace: true }), draft ? 300 : 0);
    return () => window.clearTimeout(timeout);
  }, [draft, q, composing, setParams]);
  useEffect(() => {
    const total = rows.data?.totalPages;
    if (total && page >= total) setParams((previous) => { const next = new URLSearchParams(previous); next.set('page', String(total - 1)); return next; }, { replace: true });
  }, [rows.data?.totalPages, page, setParams]);
  const change = (key: string, value?: string | null) => setParams((previous) => {
    const next = new URLSearchParams(previous);
    if (value) next.set(key, value); else next.delete(key);
    if (key !== 'page') next.delete('page');
    return next;
  });
  const clear = () => { setDraft(''); setParams({}, { replace: true }); };
  const clearSearch = () => {
    setDraft('');
    change('q', '');
    searchInput.current?.focus();
  };

  return <DirectorySection backTo="/platform/masters" backLabel="Back to masters" title={definition.title} description={definition.description} action={<MasterSyncButton state={state} />}>
    <MasterSyncStatus state={state} />
    <div className="mb-4 space-y-3">
      <div className="grid items-end gap-3 md:grid-cols-[1fr_17rem]">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
          <TextInput ref={searchInput} type="search" aria-label={`Search ${definition.title.toLowerCase()}`} value={draft} maxLength={200}
            placeholder={definition.kind === 'RTO' ? 'Search office name or registration code' : 'Search names'} className="pr-11 pl-9 [&::-webkit-search-cancel-button]:hidden"
            onCompositionStart={() => setComposing(true)} onCompositionEnd={() => setComposing(false)} onChange={(event) => setDraft(event.target.value)} />
          {draft ? <button type="button" aria-label="Clear master search" className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-lg text-muted hover:bg-rail hover:text-ink"
            onClick={clearSearch}><X aria-hidden className="size-4" /></button> : null}
        </div>
        {definition.vehicle && <div><label htmlFor="master-category" className="mb-1 block text-sm font-medium">Vehicle category</label><SearchSelect value={lob} onChange={(value) => change('lob', value)} clearable
          placeholder="All vehicle categories" id="master-category" options={VEHICLE_CATEGORIES.map((value) => ({ value, label: LOB[value] ?? value.replaceAll('_', ' ') }))} /></div>}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <FilterChips label="Status" value={status} onChange={(value) => change('status', value)} options={[{ value: undefined, label: 'All statuses' }, { value: 'ACTIVE', label: 'Active' }, { value: 'INACTIVE', label: 'Inactive' }]} />
        {parent && <Button variant="ghost" onClick={() => change('parent')}>Clear parent filter <X className="size-3" aria-hidden /></Button>}
      </div>
    </div>
    <div aria-busy={rows.isFetching || draft.trim() !== q} className="min-h-48">
      {rows.isLoading ? <PageSpinner /> : rows.error ? <Alert>{problemMessage(rows.error)} <Button variant="ghost" onClick={() => rows.refetch()}>Try again</Button>{filtering && <Button variant="ghost" onClick={clear}>Clear filters</Button>}</Alert>
        : !rows.data?.content.length ? <EmptyState icon={definition.icon} title={filtering ? `No ${definition.title.toLowerCase()} match` : `No ${definition.title.toLowerCase()} yet`}>
          <p>{filtering ? 'Try another search or clear the filters.' : 'Sync masters to import these records.'}</p>
          {filtering && <Button variant="secondary" className="mt-3" onClick={clear}>Clear filters</Button>}
        </EmptyState> : <>
          <p className="mb-2 text-sm text-muted" role="status">{masterCount(rows.data.totalElements)} {rows.data.totalElements === 1 ? 'record' : 'records'}{rows.isFetching && ' · Updating…'}</p>
          <ul className="divide-y divide-line">{rows.data.content.map((row) => <MasterRow key={row.id} row={row} definition={definition} />)}</ul>
          <nav aria-label="Master pages" className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
            <p className="text-sm text-muted">Page {masterCount(page + 1)} of {masterCount(rows.data.totalPages)}</p>
            <div className="flex gap-2"><Button variant="secondary" disabled={page === 0 || rows.isFetching} onClick={() => change('page', String(page - 1))}>Previous</Button>
              <Button variant="secondary" disabled={page + 1 >= rows.data.totalPages || rows.isFetching} onClick={() => change('page', String(page + 1))}>Next</Button></div>
          </nav>
        </>}
    </div>
  </DirectorySection>;
}
function MasterRow({ row, definition }: { row: MasterEntry; definition: MasterDefinition }) {
  const child = definition.kind === 'MAKE' ? 'models' : definition.kind === 'MODEL' ? 'variants' : undefined;
  const context = [row.makeName, row.modelName, row.code, row.stateCode, row.fuelType?.replaceAll('_', ' '),
    row.cubicCapacity ? `${masterCount(row.cubicCapacity)} cc` : undefined,
    row.seatingCapacity ? `${row.seatingCapacity} seats` : undefined,
    ...row.lobs.map((lob) => LOB[lob] ?? lob.replaceAll('_', ' '))].filter(Boolean).join(' · ');
  return <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-4 md:px-2">
    <div className="min-w-0 flex-1 basis-56"><p className="break-words whitespace-pre-line font-semibold">{row.name}</p>{context && <p className="mt-1 break-words text-sm text-muted">{context}</p>}</div>
    <div className="flex items-center gap-3"><Badge tone={row.status === 'ACTIVE' ? 'success' : 'neutral'}>{row.status === 'ACTIVE' ? 'Active' : 'Inactive'}</Badge>
      {child && <Link to={`/platform/masters/${child}?parent=${row.id}`} className="inline-flex min-h-10 items-center gap-1 text-sm font-medium text-brand hover:underline">View {child} <ArrowRight className="size-4" aria-hidden /></Link>}
    </div>
  </li>;
}
