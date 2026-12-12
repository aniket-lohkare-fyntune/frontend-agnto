import type { InputHTMLAttributes, Ref } from 'react';
import { useController, type Control, type FieldValues, type Path, type RegisterOptions } from 'react-hook-form';
import { fromLocalInput, toLocalInput } from '../lib/format';
import { Field } from './Field';
import { controlClass } from './TextInput';

interface DateTimeInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange' | 'min' | 'max'> {
  ref?: Ref<HTMLInputElement>;
  /** ISO instant (or empty). */
  value: string | null | undefined;
  /** ISO instant, or '' while the entry is incomplete or cleared. */
  onChange: (value: string) => void;
  /** ISO instants bounding the choice. */
  min?: string;
  max?: string;
  invalid?: boolean;
}

/** The native date-time picker, entered and shown in IST (the suffix says so); the value is an ISO instant. */
export function DateTimeInput({ ref, value, onChange, min, max, invalid, className = '', ...rest }: DateTimeInputProps) {
  return (
    <div className="flex items-center gap-2">
      <input
        ref={ref}
        type="datetime-local"
        value={toLocalInput(value)}
        min={toLocalInput(min) || undefined}
        max={toLocalInput(max) || undefined}
        onChange={(e) => onChange(fromLocalInput(e.target.value) ?? '')}
        aria-invalid={invalid || undefined}
        className={controlClass(invalid, `h-12 min-w-0 flex-1 md:h-11 ${className}`)}
        {...rest}
      />
      <span className="text-sm text-muted" aria-hidden>IST</span>
    </div>
  );
}

interface DateTimeFieldProps<T extends FieldValues> {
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

/** A labelled DateTimeInput bound to react-hook-form; the form value is an ISO instant. */
export function DateTimeField<T extends FieldValues>({ control, name, label, rules, min, max, hint, disabled, className }: DateTimeFieldProps<T>) {
  const { field, fieldState } = useController({ control, name, rules });
  return (
    <Field label={label} htmlFor={name} required={!!rules?.required} error={fieldState.error?.message} hint={hint} className={className}>
      <DateTimeInput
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
