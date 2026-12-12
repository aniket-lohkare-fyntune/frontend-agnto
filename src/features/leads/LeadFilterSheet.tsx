import { useForm } from 'react-hook-form';
import { LOB, PRIORITY, optionsOf } from '../../lib/enums';
import { compact } from '../../lib/format';
import { Button } from '../../ui/Button';
import { FilterChips } from '../../ui/FilterChips';
import { SearchSelectField } from '../../ui/SearchSelect';
import { Sheet } from '../../ui/Sheet';
import type { LeadFilters } from './types';

const endOfToday = () => {
  const d = new Date();
  d.setHours(23, 59, 59, 999);
  return d.toISOString();
};

interface Props {
  open: boolean;
  onClose: () => void;
  value: LeadFilters;
  onApply: (f: LeadFilters) => void;
}

export function LeadFilterSheet({ open, onClose, value, onApply }: Props) {
  const { control, handleSubmit, reset, watch, setValue } = useForm<LeadFilters>({ values: value });
  const dueToday = !!watch('followUpDueBy');

  const apply = handleSubmit((v) => {
    onApply(compact(v));
    onClose();
  });

  const EMPTY_FILTERS: LeadFilters = {
    lob: undefined,
    priority: undefined,
    followUpDueBy: undefined,
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Filter leads"
      narrow
      footer={
        <div className="flex gap-3">
          <Button
            variant="secondary"
            size="lg"
            className="flex-1"
            onClick={() => {
              reset(EMPTY_FILTERS);
              onApply({});
              onClose();
            }}
          >
            Clear all
          </Button>
          <Button size="lg" className="flex-1" onClick={apply}>
            Show leads
          </Button>
        </div>
      }
    >
      <form onSubmit={apply} className="flex flex-col gap-5">
        <SearchSelectField control={control} name="lob" label="Line of business" options={optionsOf(LOB)} placeholder="Search lines of business" />

        <section className="flex flex-col gap-3 border-b border-line pb-6" aria-labelledby="lead-filter-priority">
          <div>
            <h3 id="lead-filter-priority" className="text-sm font-semibold">Priority</h3>
            <p className="mt-1 text-[13px] text-muted">Show leads at a specific priority.</p>
          </div>
          <FilterChips
            label="Priority"
            value={watch('priority')}
            onChange={(priority) => setValue('priority', priority)}
            options={[{ value: undefined, label: 'Any' }, ...optionsOf(PRIORITY)]}
          />
        </section>

        <section className="flex flex-col gap-3" aria-labelledby="lead-filter-follow-up">
          <div>
            <h3 id="lead-filter-follow-up" className="text-sm font-semibold">Follow-up</h3>
            <p className="mt-1 text-[13px] text-muted">Find leads that need attention.</p>
          </div>
          <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors ${dueToday ? 'border-brand bg-brand-soft/50' : 'border-line hover:bg-rail'}`}>
            <input
              type="checkbox"
              className="mt-0.5 size-5 shrink-0 accent-brand"
              checked={dueToday}
              onChange={(e) => setValue('followUpDueBy', e.target.checked ? endOfToday() : undefined)}
            />
            <span>
              <span className="block text-sm font-medium">Due today or overdue</span>
              <span className="mt-1 block text-[13px] leading-5 text-muted">Only show leads with a follow-up that is due or past due.</span>
            </span>
          </label>
        </section>
      </form>
    </Sheet>
  );
}
