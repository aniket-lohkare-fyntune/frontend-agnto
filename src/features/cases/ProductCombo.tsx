import { Combobox, ComboboxButton, ComboboxInput, ComboboxOption, ComboboxOptions } from '@headlessui/react';
import { Check, ChevronDown, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { filterOptions, type SearchOption } from '../../ui/SearchSelect';
import { controlClass } from '../../ui/TextInput';

/** What the product field holds: a catalogue product, or typed text that is saved as the product's name. */
export interface ProductPick {
  productId: string;
  productName: string;
}

const USE = 'use:';
/** An insurer can have hundreds of products: list this many matches, then ask for more typing. */
const SHOWN = 40;
const same = (a: string, b: string) => a.trim().toLocaleLowerCase('en-IN') === b.trim().toLocaleLowerCase('en-IN');

interface Props extends ProductPick {
  id: string;
  /** The insurer's catalogue products (value = product id). */
  options: SearchOption[];
  onChange: (next: ProductPick) => void;
  invalid?: boolean;
  onBlur?: () => void;
}

/**
 * One product field: pick a catalogue product, or just type the name. Typed text that matches no product is offered
 * as "Use “…”" (and is also kept when the field loses focus). While a product is chosen the typed name stays on the
 * form, hidden and unsent; unpicking the product brings it back.
 */
export function ProductCombo({ id, productId, productName, options, onChange, invalid, onBlur }: Props) {
  const [query, setQuery] = useState('');
  const typed = productName.trim();
  const value = productId || (typed ? `${USE}${typed}` : null);
  const labelOf = (key: string | null) => (!key ? '' : key.startsWith(USE) ? key.slice(USE.length) : (options.find((o) => o.value === key)?.label ?? ''));
  const matches = useMemo(() => filterOptions(options, query).flatMap((g) => g.options), [options, query]);
  const text = query.trim();
  const offerUse = !!text && !options.some((o) => same(o.label, text));
  const hasValue = !!value;

  // Handlers read the latest props through a ref, so none of them works from a stale render.
  const latest = useRef({ productId, productName, value, options, onChange });
  latest.current = { productId, productName, value, options, onChange };

  // Headless UI reports `null` on blur and when the text is emptied; neither is a choice. Clearing is explicit:
  // the X button, or emptying the text and leaving the field (see `commit`).
  const choose = (key: string | null) => {
    if (!key) return;
    const cur = latest.current;
    if (key.startsWith(USE)) cur.onChange({ productId: '', productName: key.slice(USE.length) });
    else cur.onChange({ productId: key, productName: cur.productName });
  };
  // Leaving the field with text that was neither picked nor confirmed: an exact catalogue name picks that product,
  // anything else is the product's name, and empty text clears it.
  const commit = (input: string) => {
    const cur = latest.current;
    const now = input.trim();
    const shown = !cur.value ? '' : cur.value.startsWith(USE) ? cur.value.slice(USE.length) : (cur.options.find((o) => o.value === cur.value)?.label ?? '');
    if (now === shown.trim()) return;
    const hit = cur.options.find((o) => same(o.label, now));
    if (!now) cur.onChange({ productId: '', productName: '' });
    else if (hit) cur.onChange({ productId: hit.value, productName: cur.productName });
    else cur.onChange({ productId: '', productName: now });
  };

  return (
    <Combobox<string | null> value={value} onChange={choose} onClose={() => setQuery('')} immediate>
      <div className="relative">
        <ComboboxInput
          id={id}
          aria-invalid={invalid || undefined}
          className={controlClass(invalid, `h-12 md:h-11 ${hasValue ? 'pr-22' : 'pr-11'}`)}
          displayValue={labelOf}
          onChange={(e) => setQuery(e.target.value)}
          onBlur={(e) => {
            commit(e.currentTarget.value);
            onBlur?.();
          }}
          maxLength={200}
          placeholder="Type the name or search the catalogue"
          autoComplete="off"
        />
        {hasValue && (
          <button
            type="button"
            onClick={() => latest.current.onChange({ productId: '', productName: latest.current.productId ? latest.current.productName : '' })}
            aria-label={productId ? 'Unpick the product' : 'Clear the product'}
            className="absolute inset-y-0 right-11 grid w-11 place-items-center text-muted hover:text-ink"
          >
            <X className="size-4" />
          </button>
        )}
        <ComboboxButton className="absolute inset-y-0 right-0 grid w-11 place-items-center text-muted" aria-label="Show products">
          <ChevronDown className="size-4" />
        </ComboboxButton>
      </div>
      <ComboboxOptions
        anchor={{ to: 'bottom start', gap: 4 }}
        className="z-50 max-h-80 w-(--input-width) overflow-auto rounded-lg border border-line bg-canvas py-1 shadow-lg empty:invisible"
      >
        {matches.slice(0, SHOWN).map((o) => (
          <ComboboxOption key={o.value} value={o.value} className="group flex min-h-11 cursor-pointer items-center justify-between gap-3 px-3 py-2 data-focus:bg-brand-soft">
            <span className="min-w-0">
              <span className="block break-words">{o.label}</span>
              {o.description && <span className="block text-[13px] text-muted">{o.description}</span>}
            </span>
            <Check className="invisible size-4 shrink-0 text-brand group-data-selected:visible" />
          </ComboboxOption>
        ))}
        {matches.length > SHOWN && <p className="px-3 py-2 text-[13px] text-muted">{matches.length - SHOWN} more. Type to narrow the list.</p>}
        {offerUse && (
          <ComboboxOption value={`${USE}${text}`} className="group flex min-h-11 cursor-pointer items-center justify-between gap-3 border-t border-line px-3 py-2 data-focus:bg-brand-soft">
            <span className="min-w-0">
              <span className="block break-words">Use “{text}”</span>
              <span className="block text-[13px] text-muted">Not in the catalogue; saved as the product name</span>
            </span>
            <Check className="invisible size-4 shrink-0 text-brand group-data-selected:visible" />
          </ComboboxOption>
        )}
        {!offerUse && matches.length === 0 && <p className="px-3 py-2.5 text-sm text-muted">Type the product name</p>}
      </ComboboxOptions>
    </Combobox>
  );
}
