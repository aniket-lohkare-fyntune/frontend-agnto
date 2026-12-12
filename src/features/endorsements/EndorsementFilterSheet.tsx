import { useState } from 'react';
import { LOB, LOB_GROUP, LOB_INFO, lobsByGroup, type Lob, type LobGroup } from '../../lib/enums';
import { Button } from '../../ui/Button';
import { Field } from '../../ui/Field';
import { FilterChips } from '../../ui/FilterChips';
import { FormSheet } from '../../ui/FormSheet';
import { SearchSelect } from '../../ui/SearchSelect';
import { STATUS_CHIPS } from './model';
import type { EndorsementFilters } from './types';

const lobOptions = (group?: LobGroup) =>
  lobsByGroup((l) => !!LOB_INFO[l]?.casesEnabled && (!group || LOB_INFO[l].group === group)).flatMap(([g, lobs]) =>
    lobs.map((l) => ({ value: l, label: LOB[l] ?? l, group: LOB_GROUP[g] ?? g })));

/**
 * The queue's "More filters". The line of business is chosen from group chips and a searchable list, so 30+ lines never
 * become a row of chips.
 */
export function EndorsementFilterSheet({ filters, onApply, onClose }: {
  filters: EndorsementFilters;
  onApply: (patch: Partial<EndorsementFilters>) => void;
  onClose: () => void;
}) {
  const groups = lobsByGroup((l) => !!LOB_INFO[l]?.casesEnabled).map(([g]) => g);
  const [group, setGroup] = useState<LobGroup | undefined>(filters.lob ? LOB_INFO[filters.lob]?.group : undefined);
  const [lob, setLob] = useState<Lob | null>(filters.lob ?? null);
  const [status, setStatus] = useState<string | undefined>(filters.status);
  const [aged, setAged] = useState(!!filters.aged);
  return (
    <FormSheet
      title="More filters"
      submitLabel="Show endorsements"
      onClose={onClose}
      onSubmit={() => onApply({ lob: lob ?? undefined, status, aged: aged || undefined })}
      submitting={false}
      footerNote={<Button variant="ghost" onClick={() => { setGroup(undefined); setLob(null); setStatus('OPEN'); setAged(false); }}>Clear all</Button>}
    >
      <Field label="Line of business" htmlFor="endorsement-filter-lob">
        <div className="flex flex-col gap-3">
          <FilterChips
            label="Line of business group"
            value={group}
            onChange={(g) => {
              setGroup(g);
              if (g && lob && LOB_INFO[lob]?.group !== g) setLob(null);
            }}
            options={[{ value: undefined, label: 'All groups' }, ...groups.map((g) => ({ value: g, label: LOB_GROUP[g] ?? g }))]}
          />
          <SearchSelect<Lob>
            id="endorsement-filter-lob"
            value={lob}
            onChange={setLob}
            options={lobOptions(group) as { value: Lob; label: string; group: string }[]}
            placeholder={group ? `Search ${LOB_GROUP[group] ?? 'lines'}` : 'Search all lines of business'}
            clearable
          />
        </div>
      </Field>
      <Field label="Status" htmlFor="endorsement-filter-status">
        <FilterChips label="Status" value={status} onChange={setStatus} options={STATUS_CHIPS} />
      </Field>
      <Field label="Ageing">
        <FilterChips label="Ageing" value={aged ? 'aged' : undefined} onChange={(v) => setAged(v === 'aged')}
          options={[{ value: undefined, label: 'Any age' }, { value: 'aged', label: 'Open 30+ days' }]} />
      </Field>
    </FormSheet>
  );
}
