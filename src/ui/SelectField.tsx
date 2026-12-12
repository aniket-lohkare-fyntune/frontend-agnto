import { Listbox, ListboxButton, ListboxOption, ListboxOptions } from '@headlessui/react';
import { Check, ChevronDown, X } from 'lucide-react';
import { useRef, type CSSProperties } from 'react';
import { useController, type Control, type FieldValues, type Path, type RegisterOptions } from 'react-hook-form';
import { Field } from './Field';
import { controlClass } from './TextInput';

export interface Option<V extends string = string> {
  value: V;
  label: string;
}

interface SelectProps<V extends string> {
  value: V | null | undefined;
  onChange: (value: V | null) => void;
  options: Option<V>[];
  placeholder?: string;
  invalid?: boolean;
  disabled?: boolean;
  clearable?: boolean;
  id?: string;
  prefix?: string;
}

export function Select<V extends string>({ value, onChange, options, placeholder = 'Select', invalid, disabled, clearable, id, prefix }: SelectProps<V>) {
  const selected = options.find((o) => o.value === value);
  const trigger = useRef<HTMLButtonElement>(null);
  const showClear = !!clearable && value != null && value !== '' && !disabled;
  return (
    <Listbox value={value ?? null} onChange={onChange} disabled={disabled}>
      <div className="relative">
        <ListboxButton ref={trigger} id={id} aria-invalid={invalid || undefined}
          className={controlClass(invalid, `flex h-12 items-center text-left md:h-11 ${showClear ? 'pr-22' : 'pr-11'}`)}>
          <span className="flex min-w-0 items-center gap-2">
            {prefix && <span className="shrink-0 text-sm text-muted">{prefix}</span>}
            <span className={`${prefix ? 'min-w-0 truncate' : ''} ${selected ? '' : 'text-muted/80'}`} title={prefix ? selected?.label : undefined}>{selected?.label ?? placeholder}</span>
          </span>
        </ListboxButton>
        {showClear && (
          <button
            type="button"
            onClick={() => {
              onChange(null);
              trigger.current?.focus();
            }}
            aria-label="Clear selection"
            className="absolute inset-y-0 right-11 grid w-11 place-items-center text-muted hover:text-ink"
          >
            <X className="size-4" />
          </button>
        )}
        <ChevronDown aria-hidden className="pointer-events-none absolute inset-y-0 right-3.5 my-auto size-4 text-muted" />
        <ListboxOptions
          anchor={{ to: 'bottom start', gap: 4 }}
          style={{ '--anchor-max-height': '11.5rem' } as CSSProperties}
          className="z-50 max-h-48 w-(--button-width) overflow-auto rounded-lg border border-line bg-canvas py-1 shadow-lg outline-none"
        >
          {options.map((o) => (
            <ListboxOption key={o.value} value={o.value} className="group flex cursor-pointer items-center justify-between px-3 py-2.5 data-focus:bg-brand-soft">
              {o.label}
              <Check className="invisible size-4 text-brand group-data-selected:visible" />
            </ListboxOption>
          ))}
          {options.length === 0 && <p className="px-3 py-2.5 text-sm text-muted">Nothing to choose yet</p>}
        </ListboxOptions>
      </div>
    </Listbox>
  );
}

interface SelectFieldProps<T extends FieldValues, V extends string> {
  control: Control<T>;
  name: Path<T>;
  label: string;
  options: Option<V>[];
  rules?: RegisterOptions<T, Path<T>>;
  placeholder?: string;
  hint?: string;
  disabled?: boolean;
  className?: string;
}

/** A labelled Select bound to react-hook-form. */
export function SelectField<T extends FieldValues, V extends string>({ control, name, label, options, rules, placeholder, hint, disabled, className }: SelectFieldProps<T, V>) {
  const { field, fieldState } = useController({ control, name, rules });
  return (
    <Field label={label} htmlFor={name} required={!!rules?.required} error={fieldState.error?.message} hint={hint} className={className}>
      <Select<V>
        id={name}
        value={field.value}
        onChange={(v) => field.onChange(v ?? '')}
        options={options}
        placeholder={placeholder}
        invalid={!!fieldState.error}
        disabled={disabled}
        clearable={!rules?.required}
      />
    </Field>
  );
}
