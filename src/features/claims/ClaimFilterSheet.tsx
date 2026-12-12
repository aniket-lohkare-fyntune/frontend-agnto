import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { LOB, LOB_GROUP, LOB_INFO, lobsByGroup, type Lob, type LobGroup } from '../../lib/enums';
import { DateField } from '../../ui/DateField';
import { FilterChips } from '../../ui/FilterChips';
import { Field } from '../../ui/Field';
import { FormSheet } from '../../ui/FormSheet';
import { OptionSelectField, type OptionValue } from '../../ui/OptionSelect';
import { SearchSelect, SearchSelectField } from '../../ui/SearchSelect';
import { Button } from '../../ui/Button';
import { useInsurers } from '../platform/api';
import { fetchAssignees } from './api';
import { CLAIM_STATUS } from './labels';
import type { ClaimFilters, ClaimStatus } from './types';

interface Values {
  insurerId: string;
  handler: OptionValue | null;
  eventFrom: string;
  eventTo: string;
  reportedFrom: string;
  reportedTo: string;
}

const STATUSES = Object.keys(CLAIM_STATUS) as ClaimStatus[];

/** Group of a LOB (claims-enabled ones only are offered). */
const claimLobs = (group?: LobGroup) =>
  lobsByGroup((l) => !!LOB_INFO[l]?.claimsEnabled && (!group || LOB_INFO[l].group === group)).flatMap(([g, lobs]) =>
    lobs.map((l) => ({ value: l, label: LOB[l] ?? l, group: LOB_GROUP[g] ?? g })));

/**
 * The queue's "More filters": LOB by group chips and a searchable LOB list, a searchable insurer, a handler found on
 * the server, status (several) and date ranges. Applying writes them to the URL.
 */
export function ClaimFilterSheet({ filters, handlerName, onApply, onClose }: {
  filters: ClaimFilters;
  handlerName?: string;
  onApply: (next: Partial<ClaimFilters>, handlerName?: string) => void;
  onClose: () => void;
}) {
  const insurers = useInsurers();
  const groups = lobsByGroup((l) => !!LOB_INFO[l]?.claimsEnabled).map(([g]) => g);
  const initialGroup = filters.lobGroup ?? (filters.lob ? LOB_INFO[filters.lob]?.group : undefined);
  const [group, setGroup] = useState<LobGroup | undefined>(initialGroup);
  const [lob, setLob] = useState<Lob | null>(filters.lob ?? null);
  const [statuses, setStatuses] = useState<ClaimStatus[]>(filters.status ?? []);
  const { control, handleSubmit, reset } = useForm<Values>({
    defaultValues: {
      insurerId: filters.insurerId ?? '',
      handler: filters.handlerId ? { id: filters.handlerId, text: handlerName ?? 'Selected handler' } : null,
      eventFrom: filters.eventFrom ?? '',
      eventTo: filters.eventTo ?? '',
      reportedFrom: filters.reportedFrom ?? '',
      reportedTo: filters.reportedTo ?? '',
    },
  });
  const apply = handleSubmit((v) => {
    onApply(
      {
        lob: lob ?? undefined,
        lobGroup: lob ? undefined : group,
        insurerId: v.insurerId || undefined,
        handlerId: v.handler?.id || undefined,
        status: statuses.length ? statuses : undefined,
        eventFrom: v.eventFrom || undefined,
        eventTo: v.eventTo || undefined,
        reportedFrom: v.reportedFrom || undefined,
        reportedTo: v.reportedTo || undefined,
      },
      v.handler?.text,
    );
  });
  const clear = () => {
    setGroup(undefined);
    setLob(null);
    setStatuses([]);
    reset({ insurerId: '', handler: null, eventFrom: '', eventTo: '', reportedFrom: '', reportedTo: '' });
  };
  const toggle = (s: ClaimStatus) => setStatuses((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s]));
  const lobOptions = claimLobs(group);
  return (
    <FormSheet
      title="More filters"
      submitLabel="Show claims"
      onClose={onClose}
      onSubmit={apply}
      submitting={false}
      footerNote={<Button variant="ghost" onClick={clear}>Clear all</Button>}
    >
      <Field label="Line of business" htmlFor="filter-lob">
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
            id="filter-lob"
            value={lob}
            onChange={setLob}
            options={lobOptions as { value: Lob; label: string; group: string }[]}
            placeholder={group ? `Search ${LOB_GROUP[group] ?? 'lines'}` : 'Search all lines of business'}
            clearable
          />
        </div>
      </Field>
      <SearchSelectField
        control={control}
        name="insurerId"
        label="Insurer"
        placeholder={insurers.isLoading ? 'Loading…' : 'Type an insurer’s name'}
        options={(insurers.data ?? []).map((i) => ({ value: i.id, label: i.name }))}
      />
      <OptionSelectField
        control={control}
        name="handler"
        label="Handler"
        source="claim-handlers"
        placeholder="Type a handler’s name"
        fetchOptions={async (q) => ({ items: (await fetchAssignees(q)).map((u) => ({ value: u.id, label: u.fullName })), freeTextAllowed: false })}
      />
      <Field label="Status">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Status">
          {STATUSES.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={statuses.includes(s)}
              onClick={() => toggle(s)}
              className={`h-9 rounded-full px-3 text-sm font-medium ${statuses.includes(s) ? 'bg-brand text-brand-ink' : 'bg-rail hover:bg-line'}`}
            >
              {CLAIM_STATUS[s]}
            </button>
          ))}
        </div>
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <DateField control={control} name="eventFrom" label="Event from" />
        <DateField control={control} name="eventTo" label="Event to" />
        <DateField control={control} name="reportedFrom" label="Reported from" />
        <DateField control={control} name="reportedTo" label="Reported to" />
      </div>
    </FormSheet>
  );
}
