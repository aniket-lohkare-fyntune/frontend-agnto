import { useMemo, type ReactNode } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { PERMS, useAuth } from '../../../lib/auth';
import { LOB, LOB_INFO, type Lob } from '../../../lib/enums';
import { compact } from '../../../lib/format';
import { Button } from '../../../ui/Button';
import { ComboField } from '../../../ui/ComboField';
import { FilterChips } from '../../../ui/FilterChips';
import { SearchSelectField } from '../../../ui/SearchSelect';
import { SelectField } from '../../../ui/SelectField';
import { Sheet } from '../../../ui/Sheet';
import { useInsurers } from '../../platform/api';
import { searchUsers } from '../../users/api';
import { PENDING_WITH_OPTIONS } from '../outcome';
import type { CaseQueueFilters, PendingWith } from '../types';

interface Props {
  open: boolean;
  onClose: () => void;
  value: CaseQueueFilters;
  onApply: (f: CaseQueueFilters) => void;
}

const AGE_OPTIONS = [
  { value: undefined, label: 'Any' },
  { value: '3', label: '3+ days' },
  { value: '7', label: '7+ days' },
  { value: '15', label: '15+ days' },
];

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-medium">{label}</p>
      {children}
    </div>
  );
}

/** Pending with, insurer, LOB, owner, ops assignee and age; the stage tab stays on the page. */
export function CaseQueueFilterSheet({ open, onClose, value, onApply }: Props) {
  const { can } = useAuth();
  const insurers = useInsurers();
  const { control, handleSubmit, reset, setValue } = useForm<CaseQueueFilters>({ values: value });
  const insurerOptions = useMemo(() => (insurers.data ?? []).map((i) => ({ value: i.id, label: i.name })), [insurers.data]);
  const lobOptions = useMemo(() => (Object.keys(LOB) as Lob[]).filter((l) => LOB_INFO[l]?.casesEnabled).map((l) => ({ value: l, label: LOB[l] })), []);
  const underwriter = can(PERMS.caseUnderwrite);

  const apply = handleSubmit((v) => {
    onApply(compact({ ...v, ownerName: v.ownerId ? v.ownerName : undefined }));
    onClose();
  });

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Filter proposals"
      footer={
        <div className="flex gap-3">
          <Button variant="secondary" size="lg" className="flex-1" onClick={() => reset({})}>
            Clear all
          </Button>
          <Button size="lg" className="flex-1" onClick={apply}>
            Show proposals
          </Button>
        </div>
      }
    >
      <form onSubmit={apply} className="flex flex-col gap-6">
        {underwriter && (
          <Group label="Operations assignee">
            <Controller
              control={control}
              name="ops"
              render={({ field }) => (
                <FilterChips
                  label="Operations assignee"
                  value={field.value}
                  onChange={field.onChange}
                  options={[
                    { value: undefined, label: 'Everyone' },
                    { value: 'mine', label: 'Mine' },
                    { value: 'unassigned', label: 'Unassigned' },
                  ]}
                />
              )}
            />
          </Group>
        )}
        <Group label="Pending with">
          <Controller
            control={control}
            name="pendingWith"
            render={({ field }) => (
              <FilterChips<PendingWith>
                label="Pending with"
                value={field.value}
                onChange={field.onChange}
                options={[{ value: undefined, label: 'Anyone' }, ...PENDING_WITH_OPTIONS]}
              />
            )}
          />
        </Group>
        <Group label="In stage for at least">
          <Controller
            control={control}
            name="minDays"
            render={({ field }) => <FilterChips label="In stage for at least" value={field.value} onChange={field.onChange} options={AGE_OPTIONS} />}
          />
        </Group>
        <SearchSelectField control={control} name="insurerId" label="Insurer" options={insurerOptions} placeholder={insurers.isLoading ? 'Loading…' : 'Any insurer'} />
        <SelectField control={control} name="lob" label="Line of business" options={lobOptions} placeholder="Any" />
        {can(PERMS.userRead) && (
          <ComboField
            control={control}
            name="ownerId"
            label="Owner (agent)"
            queryKey="case-owner"
            search={searchUsers}
            onPick={(o) => setValue('ownerName', o?.label)}
            initialLabel={value.ownerName}
            placeholder="Anyone"
            hint="The agent the proposal belongs to"
          />
        )}
      </form>
    </Sheet>
  );
}
