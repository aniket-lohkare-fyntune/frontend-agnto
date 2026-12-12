import { Radio, RadioGroup } from '@headlessui/react';
import { useState } from 'react';
import { Field } from '../../ui/Field';
import { TextArea, TextInput } from '../../ui/TextInput';
import { PREMIUM_CHANGE_LABEL } from './model';
import type { EndorsementReason, PremiumChange } from './types';

/** The Details card as the form keeps it. */
export interface DetailsValues {
  reasonIds: string[];
  otherSelected: boolean;
  otherText: string;
  remark: string;
  premiumChange: PremiumChange | '';
}

export const emptyDetails = (): DetailsValues => ({ reasonIds: [], otherSelected: false, otherText: '', remark: '', premiumChange: '' });

/** Reasons shown before "Show all": a LOB may have many, the chosen ones always stay in view. */
const CAP = 8;
const CHANGES: PremiumChange[] = ['NONE', 'EXTRA', 'REFUND'];

interface Props {
  reasons: EndorsementReason[];
  value: DetailsValues;
  onChange: (next: DetailsValues) => void;
  errors?: Record<string, string>;
  disabled?: boolean;
  /** Unique prefix for ids, so two forms on a page do not clash. */
  idPrefix?: string;
}

/** Reasons (several, plus "Other" with text), the remark and the premium change. Shared by the Endorse popup and the Details card. */
export function DetailsFields({ reasons, value, onChange, errors = {}, disabled, idPrefix = 'details' }: Props) {
  const [all, setAll] = useState(false);
  const normal = reasons.filter((r) => !r.other && r.id);
  const other = reasons.find((r) => r.other);
  const shown = all ? normal : normal.filter((r, i) => i < CAP || value.reasonIds.includes(r.id as string));
  const hidden = normal.length - shown.length;
  const set = (patch: Partial<DetailsValues>) => onChange({ ...value, ...patch });
  const toggle = (id: string) => set({ reasonIds: value.reasonIds.includes(id) ? value.reasonIds.filter((x) => x !== id) : [...value.reasonIds, id] });
  const row = 'flex min-h-11 cursor-pointer items-start gap-3 rounded-lg px-2 py-2 hover:bg-rail';
  return (
    <div className="flex flex-col gap-5">
      <fieldset className="flex flex-col gap-1" aria-invalid={errors.reasonIds ? true : undefined} aria-describedby={errors.reasonIds ? `${idPrefix}-reasons-error` : undefined}>
        <legend className="mb-1 text-sm font-medium">Reason for the endorsement <span className="text-danger">*</span></legend>
        {shown.map((r) => (
          <label key={r.id} className={row}>
            <input type="checkbox" className="mt-1 size-4 accent-brand" checked={value.reasonIds.includes(r.id as string)} disabled={disabled} onChange={() => toggle(r.id as string)} />
            <span className="min-w-0">
              <span className="block text-[15px]">{r.name}</span>
              {r.helpText && <span className="block text-[13px] text-muted">{r.helpText}</span>}
            </span>
          </label>
        ))}
        {hidden > 0 && (
          <button type="button" className="self-start px-2 py-2 text-sm font-medium text-brand hover:underline" onClick={() => setAll(true)}>Show all {normal.length} reasons</button>
        )}
        {all && normal.length > CAP && (
          <button type="button" className="self-start px-2 py-2 text-sm font-medium text-brand hover:underline" onClick={() => setAll(false)}>Show fewer</button>
        )}
        {other && (
          <label className={row}>
            <input type="checkbox" className="mt-1 size-4 accent-brand" checked={value.otherSelected} disabled={disabled} onChange={() => set({ otherSelected: !value.otherSelected })} />
            <span className="text-[15px]">Other</span>
          </label>
        )}
        {errors.reasonIds && <p id={`${idPrefix}-reasons-error`} role="alert" className="text-[13px] text-danger">{errors.reasonIds}</p>}
      </fieldset>
      {other && value.otherSelected && (
        <Field label="Type the reason" htmlFor={`${idPrefix}-other`} required error={errors.otherText} hint={`${value.otherText.length}/${other.textMaxLength ?? 100}`}>
          <TextInput id={`${idPrefix}-other`} maxLength={other.textMaxLength ?? 100} disabled={disabled} invalid={!!errors.otherText} value={value.otherText} onChange={(e) => set({ otherText: e.target.value })} />
        </Field>
      )}
      <Field label="Remark (optional)" htmlFor={`${idPrefix}-remark`} error={errors.remark} hint="Anything to remember, for example what the insurer said on the phone.">
        <TextArea id={`${idPrefix}-remark`} maxLength={1000} disabled={disabled} invalid={!!errors.remark} value={value.remark} onChange={(e) => set({ remark: e.target.value })} />
      </Field>
      <div className="flex flex-col gap-1.5">
        <span id={`${idPrefix}-premium-label`} className="text-sm font-medium">Premium change on the letter <span className="text-danger">*</span></span>
        <RadioGroup value={value.premiumChange || undefined} onChange={(v: PremiumChange) => set({ premiumChange: v })} disabled={disabled} aria-labelledby={`${idPrefix}-premium-label`} aria-invalid={errors.premiumChange ? true : undefined} aria-describedby={errors.premiumChange ? `${idPrefix}-premium-error` : undefined} className="grid grid-cols-3 gap-2">
          {CHANGES.map((c) => (
            <Radio
              key={c}
              value={c}
              className="flex h-12 cursor-pointer items-center justify-center rounded-lg border border-line px-2 text-center text-sm data-checked:border-brand data-checked:bg-brand-soft data-checked:text-brand-strong data-disabled:opacity-60 data-focus:ring-2 data-focus:ring-brand"
            >
              {c === 'NONE' ? 'None' : PREMIUM_CHANGE_LABEL[c]}
            </Radio>
          ))}
        </RadioGroup>
        {errors.premiumChange && <p id={`${idPrefix}-premium-error`} role="alert" className="text-[13px] text-danger">{errors.premiumChange}</p>}
      </div>
    </div>
  );
}
