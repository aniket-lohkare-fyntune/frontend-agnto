import { useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { LOB, optionsOf, type Lob } from '../../lib/enums';
import { compact } from '../../lib/format';
import { Button } from '../../ui/Button';
import { DateField } from '../../ui/DateField';
import { SearchSelectField } from '../../ui/SearchSelect';
import { SelectField } from '../../ui/SelectField';
import { Sheet } from '../../ui/Sheet';
import { useInsurers } from '../platform/api';
import { RENEWAL_POLICY_STATUS, type RenewalBucket, type RenewalPolicyStatus } from './types';

type AssigneeFilter = 'all' | 'me' | 'unassigned';
type RenewalStatusFilter = 'ALL_OPEN' | RenewalBucket;
export interface RenewalFilterValues {
  lob?: Lob;
  insurerId?: string;
  policyStatus?: RenewalPolicyStatus;
  who: AssigneeFilter;
  status: RenewalStatusFilter;
  expiresFrom?: string;
  expiresTo?: string;
  closedFrom?: string;
  closedTo?: string;
}

const EMPTY: RenewalFilterValues = { who: 'all', status: 'ALL_OPEN' };
const POLICY_STATUSES = optionsOf(RENEWAL_POLICY_STATUS);
const RENEWAL_STATUSES = [
  { value: 'ALL_OPEN', label: 'All Open' },
  { value: 'OVERDUE', label: 'Expired' },
  { value: 'DUE_7', label: 'Next 7 Days' },
  { value: 'DUE_30', label: 'Next 30 Days' },
  { value: 'FOLLOW_UP_DUE', label: 'Follow-up due' },
] as const;
const ASSIGNEES = [
  { value: 'all', label: 'Everyone' },
  { value: 'me', label: 'Mine' },
  { value: 'unassigned', label: 'Unassigned' },
] as const;

interface Props {
  open: boolean;
  onClose: () => void;
  value: RenewalFilterValues;
  /** The closed view: closing dates instead of the open-only status filters. */
  closed?: boolean;
  onApply: (filters: RenewalFilterValues) => void;
}

/** Filters for the renewal queue. */
export function RenewalFilterSheet({ open, onClose, value, closed = false, onApply }: Props) {
  const insurers = useInsurers();
  const { control, handleSubmit, reset, getValues } = useForm<RenewalFilterValues>({ values: value });
  const insurerOptions = useMemo(() => (insurers.data ?? []).map((i) => ({ value: i.id, label: i.name })), [insurers.data]);
  const lobOptions = useMemo(() => optionsOf(LOB), []);

  const apply = handleSubmit((v) => {
    onApply(compact(v));
    onClose();
  });
  const clear = () => {
    reset(EMPTY);
    onApply(EMPTY);
    onClose();
  };
  const dismiss = () => {
    reset(value);
    onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={dismiss}
      title="Filter renewals"
      narrow
      footer={
        <div className="flex gap-3">
          <Button variant="secondary" size="lg" className="flex-1" onClick={clear}>
            Clear all
          </Button>
          <Button size="lg" className="flex-1" onClick={apply}>
            Show renewals
          </Button>
        </div>
      }
    >
      <form onSubmit={apply} className="flex flex-col gap-5">
        <SearchSelectField control={control} name="lob" label="LOB" options={lobOptions} placeholder="Any line of business" />
        <SearchSelectField
          control={control}
          name="insurerId"
          label="Insurance company"
          options={insurerOptions}
          placeholder={insurers.isLoading ? 'Loading…' : 'Any insurer'}
        />
        {!closed && <SelectField control={control} name="policyStatus" label="Policy status" options={POLICY_STATUSES} placeholder="Any status" />}
        <SelectField control={control} name="who" label="Assigned to" options={[...ASSIGNEES]} />
        {!closed && <SelectField control={control} name="status" label="Renewal status" options={[...RENEWAL_STATUSES]} />}
        {closed && (
          <>
            <DateField control={control} name="closedFrom" label="Closed from" />
            <DateField
              control={control}
              name="closedTo"
              label="Closed to"
              rules={{ validate: (v) => !v || !getValues('closedFrom') || v >= getValues('closedFrom')! || 'Must be on or after the start' }}
            />
          </>
        )}
        <DateField control={control} name="expiresFrom" label="Renewal start date from" />
        <DateField
          control={control}
          name="expiresTo"
          label="Renewal end date to"
          rules={{ validate: (v) => !v || !getValues('expiresFrom') || v >= getValues('expiresFrom')! || 'Must be on or after the start' }}
        />
      </form>
    </Sheet>
  );
}
