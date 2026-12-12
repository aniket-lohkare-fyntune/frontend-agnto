import { useState, type InputHTMLAttributes, type ReactNode, type Ref } from 'react';
import { useController, type Control, type FieldValues, type Path, type RegisterOptions } from 'react-hook-form';
import { groupDecimal, normaliseDecimal } from '../lib/format';
import { Field } from './Field';
import { controlClass } from './TextInput';

/**
 * Numbers are held as strings ("12", "12500.50") so no float rounding ever touches a premium or a sum insured.
 * The keyboard is numeric on phones (`inputMode`), and anything but digits and one dot is dropped as it is typed.
 */

type BaseInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'inputMode' | 'prefix'>;

export interface NumberInputProps extends BaseInputProps {
  ref?: Ref<HTMLInputElement>;
  value: string | null | undefined;
  onChange: (value: string) => void;
  /** Fraction digits allowed; 0 makes it an integer field. */
  decimals?: number;
  invalid?: boolean;
  prefix?: ReactNode;
  suffix?: ReactNode;
  /** Shows Indian digit grouping (12,50,000) while the field is not focused. */
  grouped?: boolean;
}

/** Keeps digits and, when decimals are allowed, one dot with up to `decimals` digits after it. Allows a trailing dot while typing. */
export function sanitizeNumberTyping(text: string, decimals: number): string {
  let out = '';
  let dot = false;
  let frac = 0;
  for (const ch of text) {
    if (ch >= '0' && ch <= '9') {
      if (dot) {
        if (frac >= decimals) continue;
        frac++;
      }
      out += ch;
    } else if (ch === '.' && decimals > 0 && !dot) {
      dot = true;
      out += out ? '.' : '0.';
    }
  }
  return out;
}

export function NumberInput({ ref, value, onChange, decimals = 0, invalid, prefix, suffix, grouped, className = '', onFocus, onBlur, ...rest }: NumberInputProps) {
  const [focused, setFocused] = useState(false);
  // A loaded draft may carry a JSON number; the field always works on its string form.
  const raw = value === null || value === undefined ? '' : String(value);
  const shown = grouped && !focused && raw ? groupDecimal(raw, raw.includes('.') ? decimals : 0) : raw;
  return (
    <div className="relative">
      {prefix && <span className="pointer-events-none absolute inset-y-0 left-0 grid w-9 place-items-center text-muted">{prefix}</span>}
      <input
        ref={ref}
        type="text"
        inputMode={decimals > 0 ? 'decimal' : 'numeric'}
        autoComplete="off"
        aria-invalid={invalid || undefined}
        value={shown}
        onChange={(e) => onChange(sanitizeNumberTyping(e.target.value, decimals))}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          const norm = normaliseDecimal(raw, decimals);
          if (norm !== raw) onChange(norm);
          onBlur?.(e);
        }}
        className={controlClass(invalid, `h-12 tabular-nums md:h-11 ${prefix ? 'pl-9' : ''} ${suffix ? 'pr-10' : ''} ${className}`)}
        {...rest}
      />
      {suffix && <span className="pointer-events-none absolute inset-y-0 right-0 grid w-10 place-items-center text-muted">{suffix}</span>}
    </div>
  );
}

/** Rupees, two decimals, grouped as 12,50,000.00 when not being edited. */
export function MoneyInput(props: Omit<NumberInputProps, 'decimals' | 'prefix' | 'grouped'>) {
  return <NumberInput {...props} decimals={2} prefix="₹" grouped />;
}

/** A percentage with up to two decimals. */
export function PercentInput(props: Omit<NumberInputProps, 'suffix'>) {
  return <NumberInput decimals={2} {...props} suffix="%" />;
}

interface NumberFieldProps<T extends FieldValues> {
  control: Control<T>;
  name: Path<T>;
  label: string;
  rules?: RegisterOptions<T, Path<T>>;
  hint?: string;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  decimals?: number;
  suffix?: ReactNode;
}

function useNumberController<T extends FieldValues>(control: Control<T>, name: Path<T>, rules?: RegisterOptions<T, Path<T>>) {
  return useController({ control, name, rules });
}

/** A labelled NumberInput bound to react-hook-form; the form value is a string. */
export function NumberField<T extends FieldValues>({ control, name, label, rules, hint, placeholder, disabled, className, decimals = 0, suffix }: NumberFieldProps<T>) {
  const { field, fieldState } = useNumberController(control, name, rules);
  return (
    <Field label={label} htmlFor={name} required={!!rules?.required} error={fieldState.error?.message} hint={hint} className={className}>
      <NumberInput
        id={name}
        ref={field.ref}
        name={field.name}
        value={field.value}
        onChange={field.onChange}
        onBlur={field.onBlur}
        decimals={decimals}
        suffix={suffix}
        placeholder={placeholder}
        disabled={disabled}
        invalid={!!fieldState.error}
      />
    </Field>
  );
}

/** A labelled MoneyInput bound to react-hook-form; the form value is a decimal string such as "12500.50". */
export function MoneyField<T extends FieldValues>({ control, name, label, rules, hint, placeholder, disabled, className }: Omit<NumberFieldProps<T>, 'decimals' | 'suffix'>) {
  const { field, fieldState } = useNumberController(control, name, rules);
  return (
    <Field label={label} htmlFor={name} required={!!rules?.required} error={fieldState.error?.message} hint={hint} className={className}>
      <MoneyInput
        id={name}
        ref={field.ref}
        name={field.name}
        value={field.value}
        onChange={field.onChange}
        onBlur={field.onBlur}
        placeholder={placeholder}
        disabled={disabled}
        invalid={!!fieldState.error}
      />
    </Field>
  );
}

/** A labelled PercentInput bound to react-hook-form. */
export function PercentField<T extends FieldValues>({ control, name, label, rules, hint, placeholder, disabled, className, decimals = 2 }: Omit<NumberFieldProps<T>, 'suffix'>) {
  const { field, fieldState } = useNumberController(control, name, rules);
  return (
    <Field label={label} htmlFor={name} required={!!rules?.required} error={fieldState.error?.message} hint={hint} className={className}>
      <PercentInput
        id={name}
        ref={field.ref}
        name={field.name}
        value={field.value}
        onChange={field.onChange}
        onBlur={field.onBlur}
        decimals={decimals}
        placeholder={placeholder}
        disabled={disabled}
        invalid={!!fieldState.error}
      />
    </Field>
  );
}
