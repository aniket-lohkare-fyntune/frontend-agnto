import { Combobox, ComboboxButton, ComboboxInput, ComboboxOption, ComboboxOptions } from '@headlessui/react';
import { useQuery } from '@tanstack/react-query';
import { Check, ChevronDown, PenLine, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { filterOptions } from './SearchSelect';
import { Spinner } from './Spinner';
import { controlClass } from './TextInput';
import type { FetchOptions, OptionItem, OptionValue } from './OptionSelect';
import { sameOption } from './optionList';

interface MultiOptionSelectProps {
  value: OptionValue[] | null | undefined;
  onChange: (value: OptionValue[]) => void;
  /** A fixed list (INLINE source): filtered locally, no free text. */
  options?: OptionItem[];
  /** A server-backed source: type-ahead over `fetchOptions`, free text when the source allows it. */
  fetchOptions?: FetchOptions;
  /** Cache key for a server-backed source. */
  source?: string;
  placeholder?: string;
  invalid?: boolean;
  disabled?: boolean;
  id?: string;
  onBlur?: () => void;
  debounceMs?: number;
}

/**
 * Picks several options, shown as removable chips above a type-to-filter list that stays open while picking.
 * Checkmarks show what is already picked. Handles a 20-option list (scrolls) and, for a server source that allows
 * it, the user's own wording as `{ text }`.
 */
export function MultiOptionSelect({ value, onChange, options, fetchOptions, source = '', placeholder, invalid, disabled, id, onBlur, debounceMs = 250 }: MultiOptionSelectProps) {
  const picked = useMemo(() => value ?? [], [value]);
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [active, setActive] = useState(false);
  const remote = !options && !!fetchOptions;

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), debounceMs);
    return () => clearTimeout(t);
  }, [query, debounceMs]);

  const { data, isFetching, isError } = useQuery({
    queryKey: ['options', source, null, debounced],
    queryFn: () => fetchOptions!(debounced, null),
    enabled: remote && active && !disabled,
    staleTime: 5 * 60_000,
    placeholderData: (prev) => prev,
  });

  const items: OptionItem[] = useMemo(
    () => (options ? filterOptions(options.map((o) => ({ value: o.value, label: o.label })), query).flatMap((g) => g.options) : (data?.items ?? [])),
    [options, query, data],
  );
  const typed = query.trim();
  const offerTyped = remote && !!data?.freeTextAllowed && !!typed && !items.some((o) => o.label.toLocaleLowerCase() === typed.toLocaleLowerCase()) && !picked.some((p) => !p.id && sameOption(p, { text: typed }));

  const remove = (item: OptionValue) => onChange(picked.filter((o) => !sameOption(o, item)));

  return (
    <Combobox<OptionValue, true> multiple value={picked} by={sameOption} onChange={(v) => { onChange(v); setQuery(''); }} onClose={() => setQuery('')} disabled={disabled} immediate>
      {picked.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-1.5" aria-label="Selected">
          {picked.map((p) => (
            <li key={p.id ?? `t:${p.text}`} className="inline-flex min-h-8 items-center gap-1 rounded-full border border-line bg-brand-soft py-0.5 pr-1 pl-3 text-sm">
              <span>{p.text ?? p.id}</span>
              {!disabled && (
                <button type="button" onClick={() => remove(p)} aria-label={`Remove ${p.text ?? p.id}`} className="-my-2 -mr-1.5 grid size-11 place-items-center rounded-full text-muted hover:text-ink">
                  <X className="size-3.5" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="relative">
        <ComboboxInput
          id={id}
          aria-invalid={invalid || undefined}
          className={controlClass(invalid, 'h-12 pr-11 md:h-11')}
          displayValue={() => query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => setActive(true)}
          onBlur={onBlur}
          placeholder={placeholder ?? (picked.length ? 'Add more' : 'Select one or more')}
          autoComplete="off"
        />
        <ComboboxButton className="absolute inset-y-0 right-0 grid w-11 place-items-center text-muted" aria-label="Show options" onClick={() => setActive(true)}>
          {isFetching ? <Spinner className="size-4" /> : <ChevronDown className="size-4" />}
        </ComboboxButton>
      </div>
      <ComboboxOptions modal={false} anchor={{ to: 'bottom start', gap: 4 }} className="z-50 max-h-72 w-(--input-width) overflow-auto rounded-lg border border-line bg-canvas py-1 shadow-lg empty:invisible">
        {items.map((o) => (
          <ComboboxOption key={o.value} value={{ id: o.value, text: o.label }} className="group flex min-h-11 cursor-pointer items-center justify-between gap-3 px-3 py-2 data-focus:bg-brand-soft">
            {o.label}
            <Check className="invisible size-4 shrink-0 text-brand group-data-selected:visible" />
          </ComboboxOption>
        ))}
        {offerTyped && (
          <ComboboxOption value={{ text: typed }} className="flex min-h-11 cursor-pointer items-center gap-2 border-t border-line px-3 py-2 first:border-0 data-focus:bg-brand-soft">
            <PenLine className="size-4 shrink-0 text-brand" aria-hidden />
            <span>
              Add “<span className="font-medium">{typed}</span>”
            </span>
          </ComboboxOption>
        )}
        {!isFetching && items.length === 0 && !offerTyped && (!remote || data) && (
          <p className="px-3 py-2.5 text-sm text-muted">{typed ? `No matches for “${typed}”` : 'Nothing to choose yet'}</p>
        )}
        {isError && <p className="px-3 py-2.5 text-sm text-danger">Couldn’t load options. Type again to retry.</p>}
      </ComboboxOptions>
    </Combobox>
  );
}
