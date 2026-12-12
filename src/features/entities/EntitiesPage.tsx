import { Network, Plus, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { problemMessage } from '../../lib/api';
import { PERMS, useAuth } from '../../lib/auth';
import { ENTITY_TYPE, type EntityType } from '../../lib/enums';
import { Alert } from '../../ui/Alert';
import { Badge } from '../../ui/Badge';
import { Button, ButtonLink } from '../../ui/Button';
import { EmptyState } from '../../ui/EmptyState';
import { FilterChips } from '../../ui/FilterChips';
import { PageSpinner } from '../../ui/Spinner';
import { controlClass } from '../../ui/TextInput';
import { SetupSection } from '../setup/SetupLayout';
import { useEntities, useEntity, type BusinessEntity } from './api';
import { appointmentLine, issuedCodes, useAppointmentNames } from './appointment';
import { EntityRowActions } from './EntityRowActions';
import { EntitySheet } from './EntitySheet';

export function EntitiesPage() {
  const { can } = useAuth();
  const [type, setType] = useState<EntityType>();
  const [status, setStatus] = useState<'ACTIVE' | 'INACTIVE' | undefined>('ACTIVE');
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  // The selected entity is always identified by UUID, even when licensee names match.
  const [selected, setSelected] = useState<{ id: string; rename?: boolean } | null>(null);
  const entities = useEntities({ type, status, q: debounced || undefined });
  const names = useAppointmentNames();
  const list = entities.data?.pages.flatMap((p) => p.content) ?? [];
  const listed = selected ? list.find((e) => e.id === selected.id) : undefined;
  const fetched = useEntity(selected && !listed ? selected.id : undefined);
  const open: BusinessEntity | undefined = listed ?? fetched.data;
  const filtered = !!(type || debounced || status !== 'ACTIVE');

  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <SetupSection
      title="Business entities"
      description="Your agencies, POS and partners, each with the principal that appointed it."
      action={
          can(PERMS.entityManage) && (
            <ButtonLink to="/setup/entities/new">
              <Plus className="size-4" /> Add entity
            </ButtonLink>
          )
      }
    >
      <div className="flex flex-col gap-3 pb-3">
        <label className="relative">
          <span className="sr-only">Search entities</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or code" className={controlClass(false, 'h-12 pl-9 md:h-11')} />
        </label>
        <div className="flex flex-col gap-2 md:flex-row md:justify-between">
          <FilterChips
            label="Type"
            value={type}
            onChange={setType}
            options={[
              { value: undefined, label: 'All types' },
              { value: 'AGENCY', label: 'Agencies' },
              { value: 'POS', label: 'POS' },
              { value: 'PARTNER', label: 'Partners' },
            ]}
          />
          <FilterChips
            label="Status"
            value={status}
            onChange={setStatus}
            options={[
              { value: 'ACTIVE', label: 'Active' },
              { value: 'INACTIVE', label: 'Inactive' },
              { value: undefined, label: 'Both' },
            ]}
          />
        </div>
      </div>

      {entities.isLoading ? (
        <PageSpinner />
      ) : entities.error ? (
        <Alert>{problemMessage(entities.error)}</Alert>
      ) : list.length === 0 ? (
        <EmptyState icon={Network} title={filtered ? 'Nothing matches' : 'No entities yet'}>
          {filtered
            ? 'Try another search or filter.'
            : can(PERMS.entityManage)
              ? 'Record each agency, POS or partner you sell through, with the insurer or intermediary that appointed it.'
              : 'An admin hasn’t recorded any yet.'}
        </EmptyState>
      ) : (
        <ul className="divide-y divide-line">
          {list.map((e) => (
            <li key={e.id} className="flex items-center gap-1 hover:bg-rail/60">
              <button type="button" onClick={() => setSelected({ id: e.id })} className="flex min-w-0 flex-1 items-center gap-3 py-3 text-left md:px-2">
                <span className="grid h-10 w-14 shrink-0 place-items-center rounded-lg bg-brand-soft text-xs font-bold text-brand-strong">{ENTITY_TYPE[e.type]}</span>
                <span className="min-w-0 flex-1">
                  <span className={`block truncate font-semibold ${e.status === 'INACTIVE' ? 'text-muted' : ''}`}>{e.name}</span>
                  {e.type === 'POS' && e.contactName && <span className="block truncate text-sm text-muted">Contact {e.contactName}</span>}
                  <span className="block truncate text-sm text-muted">{appointmentLine(e, names)}</span>
                </span>
                <span className="hidden shrink-0 text-right text-sm md:block">
                  <span className="block font-medium">{issuedCodes(e)}</span>
                  {e.licenceNumber && <span className="block text-muted">Licence {e.licenceNumber}</span>}
                </span>
                {e.status === 'INACTIVE' && <Badge>Inactive</Badge>}
              </button>
              <EntityRowActions entity={e} onRename={() => setSelected({ id: e.id, rename: true })} />
            </li>
          ))}
        </ul>
      )}
      {entities.hasNextPage && (
        <div className="flex justify-center pt-4">
          <Button variant="secondary" onClick={() => entities.fetchNextPage()} loading={entities.isFetchingNextPage}>
            Show more
          </Button>
        </div>
      )}

      {selected && open && <EntitySheet key={open.id} entity={open} startRenaming={selected.rename} onClose={() => setSelected(null)} />}
    </SetupSection>
  );
}
