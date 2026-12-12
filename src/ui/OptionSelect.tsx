import { Combobox, ComboboxButton, ComboboxInput, ComboboxOption, ComboboxOptions } from '@headlessui/react';
import { useQuery } from '@tanstack/react-query';
import { Check, ChevronDown, PenLine, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useController, type Control, type FieldValues, type Path, type RegisterOptions } from 'react-hook-form';
import { Field } from './Field';
import { Spinner } from './Spinner';
import { controlClass } from './TextInput';

/**
 * A server-backed pick: `id` is the master row's id, `text` its display text. While a master is empty (or does not
 * know the value) and the source allows it, the user's own words are kept as `{ text }` with no id.
 */
export interface OptionValue {
  id?: string;
  text?: string;
}

export interface OptionItem {
  value: string;
  label: string;
}

export interface OptionPage {
  items: OptionItem[];
  freeTextAllowed: boolean;
}

export type FetchOptions = (q: string, parent: string | null) => Promise<OptionPage>;

interface OptionSelectProps {
  value: OptionValue | null | undefined;
  onChange: (value: OptionValue | null) => void;
  fetchOptions: FetchOptions;
  /** Cache key for this source, e.g. "VEHICLE_MODEL". */
  source: string;
  /** The parent pick's id (make for a model); refetches when it changes. */
  parent?: string | null;
  placeholder?: string;
  invalid?: boolean;
  disabled?: boolean;
  clearable?: boolean;
  id?: string;
  onBlur?: () => void;
  debounceMs?: number;
  maxOptions?: number;
  deduplicateLabels?: boolean;
  /** Proposal fields may accept custom text only while the master source is empty. */
  restrictFreeTextToEmptyMaster?: boolean;
}

const same = (a: OptionValue | null, b: OptionValue | null) => (a?.id || b?.id ? a?.id === b?.id : (a?.text ?? '') === (b?.text ?? ''));
const isBlank = (v: OptionValue | null | undefined) => !v || (!v.id && !v.text);

/** Type-ahead over `fetchOptions`, debounced; falls back to free text when the source allows it. */
export function OptionSelect({
  value,
  onChange,
  fetchOptions,
  source,
  parent = null,
  placeholder = 'Type to search',
  invalid,
  disabled,
  clearable,
  id,
  onBlur,
  debounceMs = 250,
  maxOptions,
  deduplicateLabels = false,
  restrictFreeTextToEmptyMaster = false,
}: OptionSelectProps) {
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  // Nothing is fetched until the user first focuses the field, so a long form doesn't fire a request per picker.
  const [active, setActive] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), debounceMs);
    return () => clearTimeout(t);
  }, [query, debounceMs]);

  const { data, isFetching, isError } = useQuery({
    queryKey: ['options', source, parent, debounced],
    queryFn: () => fetchOptions(debounced, parent),
    enabled: active && !disabled,
    staleTime: 5 * 60_000,
    placeholderData: (prev) => prev,
  });
  const master = useQuery({
    queryKey: ['options', source, parent, ''],
    queryFn: () => fetchOptions('', parent),
    enabled: active && !disabled && restrictFreeTextToEmptyMaster,
    staleTime: 5 * 60_000,
  });
  const allItems = data?.items ?? [];
  const uniqueItems = useMemo(() => {
    if (!deduplicateLabels) return allItems;
    const labels = new Map<string, OptionItem>();
    for (const item of allItems) {
      const key = item.label.normalize('NFKC').toLocaleLowerCase('en-IN').replace(/[^a-z0-9]/g, '');
      const existing = labels.get(key);
      if (!existing || item.value === value?.id) labels.set(key, item);
    }
    return [...labels.values()];
  }, [allItems, deduplicateLabels, value?.id]);
  const items = useMemo(() => {
    if (maxOptions === undefined) return uniqueItems;
    const visible = uniqueItems.slice(0, maxOptions);
    const selected = uniqueItems.find((item) => item.value === value?.id);
    if (selected && !visible.some((item) => item.value === selected.value) && maxOptions > 0) {
      visible[visible.length - 1] = selected;
    }
    return visible;
  }, [uniqueItems, maxOptions, value?.id]);
  const hasMoreOptions = maxOptions !== undefined && uniqueItems.length > maxOptions;
  const freeText = !!data?.freeTextAllowed;
  const typed = query.trim();
  const typedOption = useMemo<OptionValue | null>(() => (typed ? { text: typed } : null), [typed]);
  const masterKnownEmpty = !!master.data && master.data.items.length === 0;
  const allowFreeText = freeText && (!restrictFreeTextToEmptyMaster || masterKnownEmpty);
  const offerTyped = allowFreeText && !!typed && !uniqueItems.some((o) => o.label.toLocaleLowerCase() === typed.toLocaleLowerCase());
  const hasValue = !isBlank(value);
  const inputRef = useRef<HTMLInputElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  return (
    <Combobox<OptionValue | null> value={hasValue ? value! : null} by={same} onChange={onChange} onClose={() => setQuery('')} disabled={disabled} immediate>
      <div className="relative">
        <ComboboxInput
          ref={inputRef}
          id={id}
          aria-invalid={invalid || undefined}
          className={controlClass(invalid, `h-12 md:h-11 ${clearable && hasValue ? 'pr-22' : 'pr-11'}`)}
          displayValue={(v: OptionValue | null) => v?.text ?? ''}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => setActive(true)}
          onMouseDown={() => {
            // `immediate` only opens on focus: reopen when the already-focused field is clicked again (e.g. after a pick).
            const input = inputRef.current;
            if (input && document.activeElement === input && !input.hasAttribute('data-open')) buttonRef.current?.click();
          }}
          onBlur={() => {
            // An empty master: keep what was typed rather than silently dropping it.
            if (typed && allowFreeText && items.length === 0 && typed !== value?.text) onChange({ text: typed });
            onBlur?.();
          }}
          placeholder={placeholder}
          autoComplete="off"
        />
        {clearable && hasValue && !disabled && (
          <button
            type="button"
            // Keep focus on the input so clearing doesn't blur (and validate) the field first.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onChange(null);
              setQuery('');
              inputRef.current?.focus();
            }}
            aria-label="Clear selection"
            className="absolute inset-y-0 right-11 grid w-11 place-items-center text-muted hover:text-ink"
          >
            <X className="size-4" />
          </button>
        )}
        <ComboboxButton ref={buttonRef} className="absolute inset-y-0 right-0 grid w-11 place-items-center text-muted" aria-label="Show options" onClick={() => setActive(true)}>
          {isFetching ? <Spinner className="size-4" /> : <ChevronDown className="size-4" />}
        </ComboboxButton>
      </div>
      {/* Not modal: a modal list makes the rest of the page inert, so the clear button or a sheet's Cancel needed two clicks. */}
      <ComboboxOptions
        modal={false}
        anchor={{ to: 'bottom start', gap: 4 }}
        className="z-50 max-h-80 w-(--input-width) overflow-auto rounded-lg border border-line bg-canvas py-1  empty:invisible"
      >
        {items.map((o) => (
          <ComboboxOption
            key={o.value}
            value={{ id: o.value, text: o.label }}
            className="group flex min-h-11 cursor-pointer items-center justify-between gap-3 px-3 py-2 data-focus:bg-brand-soft"
          >
            {o.label}
            <Check className="invisible size-4 shrink-0 text-brand group-data-selected:visible" />
          </ComboboxOption>
        ))}
        {offerTyped && typedOption && (
          <ComboboxOption value={typedOption} className="flex min-h-11 cursor-pointer items-center gap-2 border-t border-line px-3 py-2 first:border-0 data-focus:bg-brand-soft">
            <PenLine className="size-4 shrink-0 text-brand" aria-hidden />
            <span>
              Use “<span className="font-medium">{typed}</span>”
            </span>
          </ComboboxOption>
        )}
        {hasMoreOptions && (
          <p className="border-t border-line px-3 py-2 text-xs text-muted">
            Showing the first {maxOptions} matches. Type to narrow the list.
          </p>
        )}
        {!isFetching && items.length === 0 && !offerTyped && data && (
          <p className="px-3 py-2.5 text-sm text-muted">
            {allowFreeText ? 'No list yet — type the value' : debounced ? `No matches for “${debounced}”` : 'Nothing to choose yet'}
          </p>
        )}
        {restrictFreeTextToEmptyMaster && master.isError && (
          <p className="px-3 py-2.5 text-sm text-danger">Couldn’t verify the master list. Try again before entering a value.</p>
        )}
        {isError && <p className="px-3 py-2.5 text-sm text-danger">Couldn’t load options. Type again to retry.</p>}
      </ComboboxOptions>
    </Combobox>
  );
}

interface OptionSelectFieldProps<T extends FieldValues> extends Pick<OptionSelectProps, 'fetchOptions' | 'source' | 'parent' | 'placeholder' | 'debounceMs'> {
  control: Control<T>;
  name: Path<T>;
  label: string;
  rules?: RegisterOptions<T, Path<T>>;
  hint?: string;
  disabled?: boolean;
  className?: string;
  /**
   * Clears this field whenever `parent` changes (make → model → variant). Off by default: it also fires when the
   * form is reset with loaded values, so forms that load drafts should clear children from the parent's onChange instead.
   */
  resetOnParentChange?: boolean;
}

/** A labelled OptionSelect bound to react-hook-form; the form value is `{ id?, text? }` or null. */
export function OptionSelectField<T extends FieldValues>({ control, name, label, rules, hint, disabled, className, resetOnParentChange, ...select }: OptionSelectFieldProps<T>) {
  const { field, fieldState } = useController({ control, name, rules });
  const parent = select.parent ?? null;
  const previous = useRef(parent);
  const reset = !!resetOnParentChange;
  const { onChange } = field;

  useEffect(() => {
    if (previous.current !== parent) {
      previous.current = parent;
      if (reset) onChange(null);
    }
  }, [parent, reset, onChange]);

  return (
    <Field label={label} htmlFor={name} required={!!rules?.required} error={fieldState.error?.message} hint={hint} className={className}>
      <OptionSelect
        {...select}
        id={name}
        value={field.value}
        onChange={field.onChange}
        onBlur={field.onBlur}
        invalid={!!fieldState.error}
        disabled={disabled}
        clearable={!rules?.required}
      />
    </Field>
  );
}
