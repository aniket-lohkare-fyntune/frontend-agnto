import { useEffect } from 'react';
import { Controller, useWatch, type Control, type Path, type UseFormSetValue } from 'react-hook-form';
import { moneyText } from '../../../lib/format';
import { Alert } from '../../../ui/Alert';
import { ChipGroup } from '../../../ui/ChipGroup';
import { DateField, todayIso } from '../../../ui/DateField';
import { Field } from '../../../ui/Field';
import { FileDropField } from '../../../ui/FileDrop';
import { MoneyField, PercentField } from '../../../ui/NumberField';
import { SelectField } from '../../../ui/SelectField';
import { TextArea } from '../../../ui/TextInput';
import { COUNTER_OFFER, kindItemLink, PENDING_WITH_OPTIONS } from '../outcome';
import type { PendingWith } from '../types';
import { acceptFor, grossOf, uploadRequirementDocument, type RequirementFormValues } from './requirementForm';

export interface RequirementsForm {
  requirements: RequirementFormValues[];
}

interface Props {
  control: Control<RequirementsForm>;
  setValue: UseFormSetValue<RequirementsForm>;
  index: number;
  kinds: { value: string; label: string }[];
  members: { value: string; label: string }[];
  /** Editing an existing requirement: its kind is fixed, its state can switch between Open and Submitted. */
  editing?: { raisedOn: string; kindLabel?: string };
}

const STATUS_OPTIONS = [
  { value: 'OPEN' as const, label: 'Open' },
  { value: 'SUBMITTED' as const, label: 'Submitted to insurer' },
];

/** The fields of one requirement: kind, pending with, due date, member, description, counter-offer figures, documents. */
export function RequirementFields({ control, setValue, index, kinds, members, editing }: Props) {
  const p = (k: keyof RequirementFormValues) => `requirements.${index}.${k}` as Path<RequirementsForm>;
  const kind = useWatch({ control, name: p('kind') }) as string;
  const net = useWatch({ control, name: p('netPremium') }) as string;
  const tax = useWatch({ control, name: p('taxAmount') }) as string;
  const itemId = useWatch({ control, name: p('insuredItemId') }) as string;
  const link = kindItemLink(kind);
  const only = link === 'REQUIRED' && members.length === 1 ? members[0].value : undefined;
  // One insured (a vehicle, a single member): a kind that must name one names it.
  useEffect(() => {
    if (only && !itemId) setValue(p('insuredItemId'), only, { shouldValidate: false });
  }, [only, itemId, setValue, index]);
  const offer = kind === COUNTER_OFFER;
  const gross = grossOf(net ?? '', tax ?? '');
  const id = (k: string) => `req-${index}-${k}`;

  return (
    <div className="flex flex-col gap-5">
      {editing ? (
        <Field label="Requirement">
          <p className="font-medium">{editing.kindLabel ?? kind}</p>
        </Field>
      ) : (
        <SelectField control={control} name={p('kind')} label="Requirement" options={kinds} placeholder="What does the insurer need?" rules={{ required: 'Choose what is needed' }} />
      )}

      <Controller
        control={control}
        name={p('pendingWith')}
        rules={{ required: 'Choose who has to act' }}
        render={({ field, fieldState }) => (
          <Field label="Pending with" required error={fieldState.error?.message} hint="Who has to act next">
            <ChipGroup<PendingWith> label="Pending with" options={PENDING_WITH_OPTIONS} value={(field.value as PendingWith) || undefined} onChange={field.onChange} />
          </Field>
        )}
      />

      {editing && (
        <Controller
          control={control}
          name={p('status')}
          render={({ field }) => (
            <Field label="State">
              <ChipGroup label="State" options={STATUS_OPTIONS} value={field.value as 'OPEN' | 'SUBMITTED'} onChange={field.onChange} />
            </Field>
          )}
        />
      )}

      <DateField control={control} name={p('dueOn')} label="Due by (optional)" min={editing?.raisedOn ?? todayIso()} hint="Shown on Today for whoever it is pending with" />

      {link !== 'NONE' &&
        (members.length ? (
          <SelectField
            control={control}
            name={p('insuredItemId')}
            label={link === 'REQUIRED' ? 'For insured' : 'For insured (optional)'}
            options={members}
            placeholder="Choose the insured"
            rules={link === 'REQUIRED' ? { required: 'Choose whose requirement this is' } : undefined}
          />
        ) : link === 'REQUIRED' && kind ? (
          <Alert tone="info">This requirement names the insured (member or vehicle), and none is saved on this proposal yet. Fill in the insured’s details on the proposal first.</Alert>
        ) : null)}

      {offer && (
        <fieldset className="flex flex-col gap-4 rounded-xl border border-line p-4">
          <legend className="px-1 text-sm font-semibold">Revised premium</legend>
          <div className="grid gap-4 md:grid-cols-2">
            <MoneyField control={control} name={p('netPremium')} label="Net premium" placeholder="Enter revised net premium" rules={{ required: 'Enter the revised net premium' }} />
            <MoneyField control={control} name={p('taxAmount')} label="Tax (GST)" placeholder="Enter GST amount" rules={{ required: 'Enter the tax on it' }} />
          </div>
          <div className="flex items-baseline justify-between rounded-lg bg-rail px-3 py-2.5" aria-live="polite">
            <span className="text-sm text-muted">Gross premium (net + tax)</span>
            <span className="text-lg font-semibold tabular-nums">{gross ? moneyText(gross) : '—'}</span>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <PercentField control={control} name={p('loadingPercent')} label="Loading % (optional)" />
            <MoneyField control={control} name={p('loadingAmount')} label="Loading amount (optional)" placeholder="Enter loading amount" />
          </div>
          <Controller
            control={control}
            name={p('exclusions')}
            render={({ field }) => (
              <Field label="Exclusions (optional)" htmlFor={id('exclusions')} hint="One per line">
                <TextArea id={id('exclusions')} placeholder="Describe the exclusions" rows={3} maxLength={2000} value={field.value as string} onChange={field.onChange} onBlur={field.onBlur} />
              </Field>
            )}
          />
        </fieldset>
      )}

      <Controller
        control={control}
        name={p('description')}
        render={({ field, fieldState }) => (
          <Field label="Details (optional)" htmlFor={id('description')} error={fieldState.error?.message} hint={offer ? undefined : 'E.g. which tests, which document, what to clarify'}>
            <TextArea id={id('description')} placeholder="Describe the requirement" rows={3} maxLength={1000} value={field.value as string} onChange={field.onChange} onBlur={field.onBlur} invalid={!!fieldState.error} />
          </Field>
        )}
      />

      {kind && (
        <FileDropField
          control={control}
          name={p('documents')}
          label={editing ? 'Add documents (optional)' : 'Documents (optional)'}
          upload={uploadRequirementDocument(kind)}
          accept={acceptFor(kind)}
          capture
          maxBytes={20 * 1024 * 1024}
        />
      )}
    </div>
  );
}
