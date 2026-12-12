import type { InputHTMLAttributes, Ref } from 'react';
import { useController, type Control, type FieldValues, type Path, type RegisterOptions } from 'react-hook-form';
import { Field } from './Field';
import { controlClass } from './TextInput';

const IST = 'Asia/Kolkata';

/** Today in India (IST) as YYYY-MM-DD, the value format of a native date input. Bounds use IST like the server. */
export const todayIso = () => new Date().toLocaleDateString('en-CA', { timeZone: IST });

/** Adds months to an ISO date, clamping to the month's last day (31 Aug - 6m = 28/29 Feb), as java.time does. */
function addMonths(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = total - ny * 12;
  const last = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
  return new Date(Date.UTC(ny, nm, Math.min(d, last))).toISOString().slice(0, 10);
}

function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/**
 * Resolves a date bound: an ISO date is returned as is; `today`, `today+30d`, `today-18y`, `today-6m` are relative
 * to today in IST, with calendar arithmetic that clamps to month end (same as java.time). Anything else gives undefined.
 */
export function resolveDateBound(bound?: string | null): string | undefined {
  if (!bound) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(bound)) return bound;
  const m = /^today(?:([+-])(\d+)([dmy]))?$/i.exec(bound.trim());
  if (!m) return undefined;
  const today = todayIso();
  if (!m[1]) return today;
  const n = Number(m[2]) * (m[1] === '-' ? -1 : 1);
  const unit = m[3].toLowerCase();
  return unit === 'd' ? addDays(today, n) : addMonths(today, unit === 'm' ? n : n * 12);
}

interface DateInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange' | 'min' | 'max'> {
  ref?: Ref<HTMLInputElement>;
  value: string | null | undefined;
  onChange: (value: string) => void;
  /** ISO date or a relative bound such as `today` or `today-18y`. */
  min?: string;
  max?: string;
  invalid?: boolean;
}

/** The native date picker (best on phones); value is YYYY-MM-DD or ''. */
export function DateInput({ ref, value, onChange, min, max, invalid, className = '', ...rest }: DateInputProps) {
  return (
    <input
      ref={ref}
      type="date"
      value={value ?? ''}
      min={resolveDateBound(min)}
      max={resolveDateBound(max)}
      onChange={(e) => onChange(e.target.value)}
      aria-invalid={invalid || undefined}
      className={controlClass(invalid, `h-12 md:h-11 ${className}`)}
      {...rest}
    />
  );
}

interface DateFieldProps<T extends FieldValues> {
  control: Control<T>;
  name: Path<T>;
  label: string;
  rules?: RegisterOptions<T, Path<T>>;
  min?: string;
  max?: string;
  hint?: string;
  disabled?: boolean;
  className?: string;
}

/** A labelled DateInput bound to react-hook-form; min/max are also enforced on validation. */
export function DateField<T extends FieldValues>({ control, name, label, rules, min, max, hint, disabled, className }: DateFieldProps<T>) {
  const { field, fieldState } = useController({
    control,
    name,
    rules: {
      ...rules,
      validate: {
        ...(typeof rules?.validate === 'function' ? { custom: rules.validate } : rules?.validate),
        range: (v: string) => dateRangeProblem(v, min, max) ?? true,
      },
    } as RegisterOptions<T, Path<T>>,
  });
  return (
    <Field label={label} htmlFor={name} required={!!rules?.required} error={fieldState.error?.message} hint={hint} className={className}>
      <DateInput
        id={name}
        ref={field.ref}
        name={field.name}
        value={field.value}
        onChange={field.onChange}
        onBlur={field.onBlur}
        min={min}
        max={max}
        disabled={disabled}
        invalid={!!fieldState.error}
      />
    </Field>
  );
}

// ISO dates parse as UTC midnight, so format them in UTC to show the same calendar day everywhere.
const shortDate = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** Why a date falls outside its bounds, or undefined. Blank is not this check's business. */
export function dateRangeProblem(value: string | null | undefined, min?: string, max?: string): string | undefined {
  if (!value) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return 'Enter a valid date';
  const lo = resolveDateBound(min);
  const hi = resolveDateBound(max);
  if (lo && value < lo) return `Must be on or after ${shortDate.format(new Date(lo))}`;
  if (hi && value > hi) return `Must be on or before ${shortDate.format(new Date(hi))}`;
  return undefined;
}
