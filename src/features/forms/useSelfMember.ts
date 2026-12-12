import { useEffect } from 'react';
import { useFormContext, useWatch, type Path } from 'react-hook-form';
import { useRegistry } from './context';
import type { FormSection, FormValues } from './types';
import { fieldPath, selfMemberValues } from './values';

const NONE = '__none' as Path<FormValues>;

/**
 * An insured member whose relation is Self is the proposer: copies the proposer's name, date of birth and gender into
 * the item, keeps them in sync while Self stays selected, and returns the member keys to show read-only. Nothing is
 * locked when the form has no PROPOSER section or the proposer value is still blank.
 */
export function useSelfMember(section: FormSection, index: number | undefined): Set<string> {
  const { def, readOnly } = useRegistry();
  const { control, setValue, getValues } = useFormContext<FormValues>();
  const enabled = section.code === 'INSURED_MEMBER' && index !== undefined;
  const proposer = enabled ? def.sections.find((s) => s.code === 'PROPOSER' && !s.repeatable) : undefined;
  useWatch({ control, name: enabled && proposer ? ('PROPOSER.values' as Path<FormValues>) : NONE });
  useWatch({ control, name: enabled && proposer ? (fieldPath(section.code, 'member_relation', index) as Path<FormValues>) : NONE });
  useWatch({ control, name: enabled && proposer ? (`${section.code}.items.${index}.values` as Path<FormValues>) : NONE });
  const all = getValues();
  const item = all[section.code]?.items?.[index!];
  const copy = enabled ? selfMemberValues(section, proposer, item?.values, all.PROPOSER?.values) : {};
  // The member's own copies are part of the signature, so anything that overwrites them (a picker, a clear) is re-synced.
  const signature = JSON.stringify([copy, Object.keys(copy).map((key) => item?.values?.[key]), item?.partyId]);

  useEffect(() => {
    if (readOnly) return;
    for (const [key, value] of Object.entries(copy)) {
      const path = fieldPath(section.code, key, index) as Path<FormValues>;
      if (JSON.stringify(getValues(path)) !== JSON.stringify(value)) setValue(path, value as never, { shouldDirty: true });
    }
    // A new Self member is linked to the proposer by the server; a customer picked before switching to Self is dropped.
    const partyPath = `${section.code}.items.${index}.partyId` as Path<FormValues>;
    if (Object.keys(copy).length && !getValues(`${section.code}.items.${index}.id` as Path<FormValues>) && getValues(partyPath)) {
      setValue(partyPath, undefined as never, { shouldDirty: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, readOnly]);

  return new Set(readOnly ? [] : Object.keys(copy));
}
