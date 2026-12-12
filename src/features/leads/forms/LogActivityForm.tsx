import { useEffect, useState } from 'react';
import { useController, useForm } from 'react-hook-form';
import { ACTIVITY, STAGE, optionsOf, type ActivityType } from '../../../lib/enums';
import { compact, fromLocalInput, toLocalInput } from '../../../lib/format';
import { applyProblem } from '../../../lib/problem';
import { ChipGroup } from '../../../ui/ChipGroup';
import { DateTimeField, DateTimeInput } from '../../../ui/DateTimeField';
import { Field } from '../../../ui/Field';
import { SelectField } from '../../../ui/SelectField';
import { TextArea } from '../../../ui/TextInput';
import { useToast } from '../../../ui/Toast';
import { useDispositionOptions, useLogActivity } from '../api';
import { FormSheet } from '../../../ui/FormSheet';
import type { ActionFormProps } from './types';

interface Values {
  type: ActivityType;
  occurredAt: string;
  outcome: string;
  subDispositionId: string;
  notes: string;
  followUpAt: string;
}

/** Quick picks for the next follow-up; most calls end with "call me tomorrow" or "next week". */
function preset(days: number, hour = 10) {
  const [y, m, d] = toLocalInput(new Date()).slice(0, 10).split('-').map(Number);
  const day = new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
  return fromLocalInput(`${day}T${String(hour).padStart(2, '0')}:00`)!;
}
const PRESETS = [
  { label: 'Tomorrow', value: () => preset(1) },
  { label: 'In 3 days', value: () => preset(3) },
  { label: 'Next week', value: () => preset(7) },
];

export function LogActivityForm({ lead, onClose, defaultType = 'CALL' }: ActionFormProps & { defaultType?: ActivityType }) {
  const toast = useToast();
  const log = useLogActivity(lead.id);
  const dispositions = useDispositionOptions(lead.id, 'LOG');
  const [banner, setBanner] = useState<string>();
  const { control, register, handleSubmit, watch, setValue, setError, formState } = useForm<Values>({
    defaultValues: { type: defaultType, occurredAt: fromLocalInput(toLocalInput(new Date()))!, followUpAt: '' },
  });
  const { errors } = formState;
  const type = watch('type');
  const outcome = watch('outcome');
  // Only the outcomes that fit this kind of activity: no "Wrong number" at a meeting.
  const offered = (dispositions.data ?? []).filter((d) => d.activityTypes.includes(type));
  const disposition = offered.find((d) => d.outcome === outcome);
  const subs = disposition?.subDispositions ?? [];
  const isNote = type === 'NOTE';
  const followUpNeeded = !isNote && !!disposition?.requiresFollowUp;
  const { field: followUp } = useController({ control, name: 'followUpAt', rules: { validate: (v) => !followUpNeeded || !!v || 'Pick when to follow up' } });
  const followUpAt = followUp.value;

  // Switching the activity type drops an outcome that doesn't fit the new one.
  useEffect(() => {
    if (outcome && !offered.some((d) => d.outcome === outcome)) setValue('outcome', '');
  }, [type]);

  // A detail belongs to one outcome; drop it when the outcome changes.
  useEffect(() => setValue('subDispositionId', ''), [outcome, setValue]);

  const submit = handleSubmit(async (v) => {
    setBanner(undefined);
    try {
      await log.mutateAsync(
        compact({
          type: v.type,
          occurredAt: v.occurredAt,
          notes: v.notes.trim(),
          outcome: isNote ? undefined : v.outcome,
          subDispositionId: isNote ? undefined : v.subDispositionId,
          followUpAt: v.followUpAt || undefined,
          version: lead.version,
        }),
      );
      toast(isNote ? 'Note added' : v.followUpAt ? 'Activity logged, follow-up set' : 'Activity logged');
      onClose();
    } catch (e) {
      setBanner(applyProblem(e, setError));
    }
  });

  return (
    <FormSheet title={`Log activity for ${lead.party.displayName}`} submitLabel={isNote ? 'Add note' : 'Log activity'} onClose={onClose} onSubmit={submit} submitting={log.isPending} banner={banner}>
      <ChipGroup label="Activity type" options={optionsOf(ACTIVITY)} value={type} onChange={(t) => setValue('type', t)} />

      {!isNote && (
        <>
          <DateTimeField control={control} name="occurredAt" label="When" max={new Date().toISOString()} rules={{ required: 'Enter when it happened' }} />
          <SelectField
            control={control}
            name="outcome"
            label="Outcome"
            placeholder="How did it go?"
            options={offered.map((d) => ({ value: d.outcome, label: d.label }))}
            hint={disposition?.movesTo ? `Moves the lead to ${STAGE[disposition.movesTo]}` : undefined}
          />
          {subs.length > 0 && (
            <SelectField
              control={control}
              name="subDispositionId"
              label="Detail"
              options={subs.map((s) => ({ value: s.id, label: s.label }))}
              rules={disposition?.subDispositionRequired ? { required: 'Choose the detail' } : undefined}
            />
          )}
        </>
      )}

      <Field label={isNote ? 'Note' : 'Notes'} htmlFor="notes" error={errors.notes?.message}>
        <TextArea
          id="notes"
          rows={4}
          placeholder={isNote ? 'What should the team know?' : 'What was discussed, what they asked for'}
          {...register('notes', { maxLength: { value: 4000, message: 'Keep notes under 4000 characters' }, validate: (v) => !isNote || !!v.trim() || 'Write the note' })}
        />
      </Field>

      {!isNote && (
        <Field
          label="Next follow-up"
          htmlFor="followUpAt"
          required={followUpNeeded}
          error={errors.followUpAt?.message}
          hint={followUpNeeded ? `${disposition!.label} needs a follow-up` : 'Leave empty if no follow-up is needed'}
        >
          <div className="flex flex-wrap gap-2 pb-2">
            {PRESETS.map((p) => {
              const value = p.value();
              const on = followUpAt === value;
              return (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => followUp.onChange(on ? '' : value)}
                  aria-pressed={on}
                  className={`h-9 rounded-full border px-3.5 text-sm ${on ? 'border-brand bg-brand-soft text-brand-strong' : 'border-line'}`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
          <DateTimeInput id="followUpAt" ref={followUp.ref} value={followUpAt} onChange={followUp.onChange} onBlur={followUp.onBlur} min={new Date().toISOString()} invalid={!!errors.followUpAt} />
        </Field>
      )}
    </FormSheet>
  );
}
