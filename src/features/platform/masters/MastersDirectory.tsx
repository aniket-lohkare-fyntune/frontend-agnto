import { Search, X } from 'lucide-react';
import { useRef } from 'react';
import { useSearchParams } from 'react-router';
import { Button } from '../../../ui/Button';
import { DirectoryGrid } from '../../../ui/Directory';
import { EmptyState } from '../../../ui/EmptyState';
import { PageHeader } from '../../../ui/PageHeader';
import { TextInput } from '../../../ui/TextInput';
import { MASTER_PAGES, masterCount } from './catalog';
import { useMasterSummary } from './api';
import { MasterSyncButton, MasterSyncStatus } from './MasterSync';

export function MastersDirectory() {
  const state = useMasterSummary();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const searchInput = useRef<HTMLInputElement>(null);
  const entries = MASTER_PAGES.filter((entry) => `${entry.title} ${entry.description}`.toLowerCase().includes(q.trim().toLowerCase()));
  return <>
    <PageHeader title="Masters" subtitle="Vehicle reference data shared across every organisation." actions={<MasterSyncButton state={state} />} />
    <MasterSyncStatus state={state} />
    <div className="relative mb-5 max-w-xl">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
      <TextInput ref={searchInput} type="search" aria-label="Search master directories" value={q} maxLength={200}
        placeholder="Search makes, models, RTOs, financiers…" className="pr-11 pl-9 [&::-webkit-search-cancel-button]:hidden"
        onChange={(event) => setParams(event.target.value ? { q: event.target.value } : {}, { replace: true })} />
      {q ? <button type="button" aria-label="Clear directory search" className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-r-lg text-muted hover:bg-rail hover:text-ink"
        onClick={() => { setParams({}, { replace: true }); searchInput.current?.focus(); }}><X aria-hidden className="size-4" /></button> : null}
    </div>
    {entries.length ? <DirectoryGrid items={entries.map((entry) => {
      const count = state.summary.data?.counts[entry.kind];
      return { to: `/platform/masters/${entry.slug}`, label: entry.title, description: entry.description, icon: entry.icon,
        featured: entry.kind === 'MAKE', eyebrow: count ? `${masterCount(count.total)} ${count.total === 1 ? 'record' : 'records'}` : state.summary.isLoading ? 'Loading records…' : 'Browse records' };
    })} /> : <EmptyState icon={Search} title="No masters match"><p>Try another directory name.</p><Button className="mt-3" variant="secondary" onClick={() => setParams({}, { replace: true })}>Clear search</Button></EmptyState>}
  </>;
}
