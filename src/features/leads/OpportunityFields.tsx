import { useEffect, useRef } from 'react';
import { Controller, useFormContext, type FieldValues } from 'react-hook-form';
import { isLobOffered, LOB, PRIORITY, TIMELINE, optionsOf, type Lob, type Priority, type PurchaseTimeline } from '../../lib/enums';
import { ChipGroup } from '../../ui/ChipGroup';
import { Field } from '../../ui/Field';
import { SelectField } from '../../ui/SelectField';
import { TextInput } from '../../ui/TextInput';
import { LobPicker } from './capture/LobPicker';

interface Props {
  /** Form path of the opportunity, e.g. "opportunities.0." or "" for a flat form. */
  prefix?: string;
  /** Edit mode keeps LOB fixed (a lead's LOB can't change). */
  fixedLob?: Lob;
  /** Also offer the date the timeline points to (editing; on capture the server derives it). */
  purchaseDate?: boolean;
}

/** LOB, priority and when the customer wants to buy. */
export function OpportunityFields({ prefix = '', fixedLob, purchaseDate }: Props) {
  const { control, register, watch, setValue, formState } = useFormContext<FieldValues>();
  const n = (f: string) => `${prefix}${f}`;
  const lobPath = n('lob');
  const timelinePath = n('purchaseTimeline');

  const lobValue: string | undefined = watch(lobPath);
  const timeline: PurchaseTimeline | undefined = watch(timelinePath);
  const prevLobRef = useRef<string | undefined>(lobValue);

  useEffect(() => {
    if (prevLobRef.current !== undefined && prevLobRef.current !== lobValue) {
      setValue(timelinePath, '', { shouldDirty: true, shouldValidate: true });
    }
    prevLobRef.current = lobValue;
  }, [lobValue, setValue, timelinePath]);

  const err = (f: string) => {
    const parts = n(f).split('.');
    let node: unknown = formState.errors;
    for (const p of parts) node = (node as Record<string, unknown> | undefined)?.[p];
    return (node as { message?: string } | undefined)?.message;
  };

  return (
    <div className="grid gap-4 md:grid-cols-2">
      {fixedLob ? (
        <Field label="Line of business" hint={isLobOffered(fixedLob) ? undefined : 'No longer offered for new leads'}>
          <p className="flex h-12 items-center font-medium md:h-11">{LOB[fixedLob] ?? fixedLob}</p>
        </Field>
      ) : (
        <LobPicker control={control} name={lobPath} label="Line of business" rules={{ required: 'Choose a line of business' }} />
      )}
      <SelectField control={control} name={timelinePath} label="Wants to buy" options={optionsOf(TIMELINE)} />
      <Field label="Priority" required error={err('priority')} className="md:col-span-2">
        <Controller
          control={control}
          name={n('priority')}
          rules={{ required: 'Choose a priority' }}
          render={({ field }) => (
            <ChipGroup<Priority> label="Priority" value={field.value} onChange={field.onChange} options={optionsOf(PRIORITY)} />
          )}
        />
      </Field>
      {purchaseDate && timeline && timeline !== 'EXPLORING' && (
        <Field label="Buy by" htmlFor={n('expectedPurchaseBy')} hint="Set from what they said; change it if they gave a date">
          <TextInput id={n('expectedPurchaseBy')} type="date" {...register(n('expectedPurchaseBy'))} />
        </Field>
      )}
    </div>
  );
}