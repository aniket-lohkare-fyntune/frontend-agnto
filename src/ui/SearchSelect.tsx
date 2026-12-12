import { Combobox, ComboboxButton, ComboboxInput, ComboboxOption, ComboboxOptions } from '@headlessui/react';
import { Check, ChevronDown, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useController, type Control, type FieldValues, type Path, type RegisterOptions } from 'react-hook-form';
import { Field } from './Field';
import type { Option } from './SelectField';
import { controlClass } from './TextInput';

export interface SearchOption<V extends string = string> extends Option<V> {
  /** Heading the option is listed under; groups keep the order in which they first appear. */
  group?: string;
  /** Second line under the label, also searched. */
  description?: string;
}

interface SearchSelectProps<V extends string> {
  value: V | null | undefined;
  onChange: (value: V | null) => void;
  options: SearchOption<V>[];
  placeholder?: string;
  invalid?: boolean;
  disabled?: boolean;
  clearable?: boolean;
  id?: string;
  /** Shown when nothing matches the typed text. */
  emptyText?: (query: string) => string;
  onBlur?: () => void;
  maxOptions?: number;
}

const norm = (s: string) => s.toLocaleLowerCase('en-IN').normalize('NFKD');

/** Groups in first-seen order, each with its options, after filtering by every word of the query. */
export function filterOptions<V extends string>(options: SearchOption<V>[], query: string): { group?: string; options: SearchOption<V>[] }[] {
  const words = norm(query).split(/\s+/).filter(Boolean);
  const hits = words.length
    ? options.filter((o) => {
        const hay = norm(`${o.label} ${o.group ?? ''} ${o.description ?? ''}`);
        return words.every((w) => hay.includes(w));
      })
    : options;
  const groups = new Map<string | undefined, SearchOption<V>[]>();
  for (const o of hits) {
    const list = groups.get(o.group);
    if (list) list.push(o);
    else groups.set(o.group, [o]);
  }
  return [...groups].map(([group, opts]) => ({ group, options: opts }));
}

/** A type-to-filter picker over a local list, with optional group headings and a clear button. */
export function SearchSelect<V extends string>({ value, onChange, options, placeholder = 'Type to search', invalid, disabled, clearable, id, emptyText, onBlur, maxOptions }: SearchSelectProps<V>) {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const clearRef = useRef<HTMLButtonElement>(null);
  const optionsButtonRef = useRef<HTMLButtonElement>(null);
  const groups = useMemo(() => filterOptions(options, query), [options, query]);
  const filteredOptions = groups.flatMap((group) => group.options);
  const visibleValues = useMemo(() => {
    const visible = new Set(filteredOptions.slice(0, maxOptions).map((option) => option.value));
    if (maxOptions && value && !visible.has(value) && filteredOptions.some((option) => option.value === value)) {
      visible.delete(filteredOptions[maxOptions - 1]?.value);
      visible.add(value);
    }
    return visible;
  }, [filteredOptions, maxOptions, value]);
  const visibleGroups = maxOptions === undefined
    ? groups
    : groups.map((group) => ({ ...group, options: group.options.filter((option) => visibleValues.has(option.value)) })).filter((group) => group.options.length > 0);
  const hasMoreOptions = maxOptions !== undefined && filteredOptions.length > maxOptions;
  const byValue = useMemo(() => new Map(options.map((o) => [o.value, o])), [options]);
  const headingBase = useId();
  const hasValue = value !== null && value !== undefined && value !== '';
  const showClear = !disabled && (query.length > 0 || (clearable && hasValue));

  useEffect(() => {
    if (!showClear) return;
    const keepOpen = (event: PointerEvent) => {
      if (clearRef.current && event.composedPath().includes(clearRef.current)) event.preventDefault();
    };
    // Headless UI checks outside clicks on document capture, before the clear button can stop propagation.
    window.addEventListener('pointerup', keepOpen, true);
    return () => window.removeEventListener('pointerup', keepOpen, true);
  }, [showClear]);

  const handleClear = () => {
    setQuery('');
    if (clearable && hasValue) {
      onChange(null);
    }
    if (inputRef.current) {
      inputRef.current.value = '';
    }
  };

  return (
    <Combobox<V | null> value={hasValue ? value : null} onChange={onChange} onClose={() => setQuery('')} disabled={disabled} immediate>
      {({ open }) => (
        <>
          <div className="relative">
            <ComboboxInput
              ref={inputRef}
              id={id}
              aria-invalid={invalid || undefined}
              className={controlClass(invalid, `h-12 md:h-11 ${showClear ? 'pr-22' : 'pr-11'}`)}
              displayValue={(v: V | null) => (v ? (byValue.get(v)?.label ?? '') : '')}
              onChange={(e) => setQuery(e.target.value)}
              onClick={() => {
                if (!open) optionsButtonRef.current?.click();
              }}
              onBlur={onBlur}
              placeholder={placeholder}
              autoComplete="off"
            />
            {showClear && (
              <button
                type="button"
                ref={clearRef}
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleClear}
                aria-label={query.length > 0 ? 'Clear search' : 'Clear selection'}
                className="absolute inset-y-0 right-11 grid w-11 place-items-center text-muted hover:text-ink"
              >
                <X className="size-4" />
              </button>
            )}
            <ComboboxButton ref={optionsButtonRef} className="absolute inset-y-0 right-0 grid w-11 place-items-center text-muted" aria-label="Show options">
              <ChevronDown className="size-4" />
            </ComboboxButton>
          </div>
          <ComboboxOptions
            anchor={{ to: 'bottom start', gap: 4 }}
            style={{ '--anchor-max-height': '11rem' } as CSSProperties}
            className="z-50 w-(--input-width) overflow-y-auto rounded-lg border border-line bg-canvas py-1 shadow-lg empty:invisible"
          >
            {visibleGroups.map(({ group, options: opts }, gi) => (
              <div key={group ?? `__${gi}`} role={group ? 'group' : undefined} aria-labelledby={group ? `${headingBase}-${gi}` : undefined}>
                {group && (
                  <div
                    id={`${headingBase}-${gi}`}
                    role="presentation"
                    className="sticky top-0 bg-canvas px-3 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-muted uppercase"
                  >
                    {group}
                  </div>
                )}
                {opts.map((o) => (
                  <ComboboxOption
                    key={o.value}
                    value={o.value}
                    className="group flex min-h-10 cursor-pointer items-center justify-between gap-3 px-3 py-2.5 data-focus:bg-brand-soft"
                  >
                    <span className="min-w-0">
                      <span className="block">{o.label}</span>
                      {o.description && <span className="block text-[12px] text-muted">{o.description}</span>}
                    </span>
                    <Check className="invisible size-4 shrink-0 text-brand group-data-selected:visible" />
                  </ComboboxOption>
                ))}
              </div>
            ))}
            {hasMoreOptions && (
              <p className="border-t border-line px-3 py-2 text-xs text-muted">
                Showing the first {maxOptions} matches. Type to narrow the list.
              </p>
            )}
            {groups.length === 0 && (
              <p className="px-3 py-2 text-sm text-muted">{options.length === 0 ? 'Nothing to choose yet' : (emptyText?.(query) ?? `No matches for “${query}”`)}</p>
            )}
          </ComboboxOptions>
        </>
      )}
    </Combobox>
  );
}

interface SearchSelectFieldProps<T extends FieldValues, V extends string> {
  control: Control<T>;
  name: Path<T>;
  label: string;
  options: SearchOption<V>[];
  rules?: RegisterOptions<T, Path<T>>;
  placeholder?: string;
  hint?: string;
  disabled?: boolean;
  className?: string;
  maxOptions?: number;
  clearable?: boolean;
}

/** A labelled SearchSelect bound to react-hook-form; stores the option value ('' when cleared). */
export function SearchSelectField<T extends FieldValues, V extends string>({ control, name, label, options, rules, placeholder, hint, disabled, className, clearable, maxOptions }: SearchSelectFieldProps<T, V>) {
  const { field, fieldState } = useController({ control, name, rules });
  return (
    <Field label={label} htmlFor={name} required={!!rules?.required} error={fieldState.error?.message} hint={hint} className={className}>
      <SearchSelect<V>
        id={name}
        value={field.value}
        onChange={(v) => field.onChange(v ?? '')}
        onBlur={field.onBlur}
        options={options}
        placeholder={placeholder}
        invalid={!!fieldState.error}
        disabled={disabled}
        maxOptions={maxOptions}
        clearable={clearable ?? !rules?.required}
      />
    </Field>
  );
}
