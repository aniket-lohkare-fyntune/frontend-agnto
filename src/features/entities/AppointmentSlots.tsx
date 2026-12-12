import { INSURER_CATEGORY, type InsurerCategory } from '../../lib/enums';
import { Field } from '../../ui/Field';
import { Select } from '../../ui/SelectField';
import { TextInput } from '../../ui/TextInput';
import type { Insurer } from '../platform/api';

export interface Slot {
  insuranceCompanyId: string;
  appointmentCode: string;
}

/** One appointing insurer per category (life, general, health). */
export type Slots = Partial<Record<InsurerCategory, Slot>>;

/** Insurer categories in server order; read on use, since reference data loads after this module. */
export const categories = () => Object.keys(INSURER_CATEGORY) as InsurerCategory[];

/** The filled slots, as appointments to send. */
export const filledSlots = (slots: Slots = {}) =>
  categories().flatMap((c) => {
    const s = slots[c];
    return s?.insuranceCompanyId ? [{ insuranceCompanyId: s.insuranceCompanyId, appointmentCode: s.appointmentCode?.trim() || undefined }] : [];
  });

const ISSUED_CODE = /^[A-Za-z0-9][A-Za-z0-9_/-]*$/;

/**
 * Picks the appointing insurers in one pass: a row per category with that category's insurers and an optional
 * agent code. `categories` limits the rows, e.g. to those an entity has no live appointment in.
 */
export function AppointmentSlots({
  insurers,
  value,
  onChange,
  categories: rows = categories(),
  error,
  codeLabel = 'Agent code',
}: {
  insurers: Insurer[];
  value: Slots;
  onChange: (slots: Slots) => void;
  categories?: InsurerCategory[];
  error?: string;
  codeLabel?: string;
}) {
  const set = (c: InsurerCategory, patch: Partial<Slot>) => {
    const next: Slot = { insuranceCompanyId: '', appointmentCode: '', ...value[c], ...patch };
    onChange({ ...value, [c]: next.insuranceCompanyId ? next : undefined });
  };

  return (
    <div className="flex flex-col gap-3">
      {rows.map((c) => {
        const slot = value[c];
        const options = insurers.filter((i) => i.category === c).map((i) => ({ value: i.id, label: i.name }));
        const code = slot?.appointmentCode?.trim() ?? '';
        const codeError = code && !ISSUED_CODE.test(code) ? 'Letters, digits, -, _ and / only' : undefined;
        return (
          <fieldset key={c} className="grid gap-3 rounded-xl border border-line p-3 md:grid-cols-[1fr_12rem] md:items-start">
            <legend className="sr-only">{INSURER_CATEGORY[c]} insurer</legend>
            <Field label={INSURER_CATEGORY[c]} htmlFor={`slot-${c}`}>
              <Select
                id={`slot-${c}`}
                value={slot?.insuranceCompanyId ?? ''}
                onChange={(id) => set(c, { insuranceCompanyId: id ?? '' })}
                options={options}
                clearable
                placeholder={options.length ? 'Not appointed' : 'No active insurers'}
                disabled={!options.length}
              />
            </Field>
            {slot?.insuranceCompanyId && (
              <Field label={codeLabel} htmlFor={`slot-${c}-code`} hint="Issued by the insurer, if you have it" error={codeError}>
                <TextInput
                  id={`slot-${c}-code`}
                  value={slot.appointmentCode}
                  maxLength={50}
                  autoCapitalize="characters"
                  spellCheck={false}
                  invalid={!!codeError}
                  onChange={(e) => set(c, { appointmentCode: e.target.value })}
                />
              </Field>
            )}
          </fieldset>
        );
      })}
      {error && <p className="text-[13px] text-danger">{error}</p>}
    </div>
  );
}

/** Whether every filled slot's agent code is well-formed. */
export const slotsValid = (slots: Slots = {}) => categories().every((c) => !slots[c]?.appointmentCode?.trim() || ISSUED_CODE.test(slots[c]!.appointmentCode.trim()));
