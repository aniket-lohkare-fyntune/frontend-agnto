import { Combobox, ComboboxButton, ComboboxInput, ComboboxOption, ComboboxOptions } from '@headlessui/react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useController, type Control, type FieldValues, type Path, type RegisterOptions } from 'react-hook-form';
import { Field } from './Field';
import type { Option } from './SelectField';
import { Spinner } from './Spinner';
import { controlClass } from './TextInput';

interface ComboFieldProps<T extends FieldValues> {
  control: Control<T>;
  name: Path<T>;
  label: string;
  /** Unique cache key for this search source. */
  queryKey: string;
  search: (q: string) => Promise<Option[]>;
  rules?: RegisterOptions<T, Path<T>>;
  placeholder?: string;
  initialLabel?: string;
  hint?: string;
  /** Called with the whole option when one is picked (e.g. to keep its label). */
  onPick?: (option: Option | null) => void;
}

/** Type-ahead picker that searches the server; stores the option value (an id) in the form. */
export function ComboField<T extends FieldValues>({ control, name, label, queryKey, search, rules, placeholder = 'Type to search', initialLabel, hint, onPick }: ComboFieldProps<T>) {
  const { field, fieldState } = useController({ control, name, rules });
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [picked, setPicked] = useState<Option | null>(field.value ? { value: field.value, label: initialLabel ?? '' } : null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query), 250);
    return () => clearTimeout(t);
  }, [query]);

  const { data = [], isFetching } = useQuery({ queryKey: ['combo', queryKey, debounced], queryFn: () => search(debounced) });

  return (
    <Field label={label} htmlFor={name} required={!!rules?.required} error={fieldState.error?.message} hint={hint}>
      <Combobox
        value={picked}
        onChange={(o: Option | null) => {
          setPicked(o);
          field.onChange(o?.value ?? '');
          onPick?.(o);
        }}
        onClose={() => setQuery('')}
      >
        <div className="relative">
          <ComboboxInput
            id={name}
            aria-invalid={!!fieldState.error || undefined}
            className={controlClass(!!fieldState.error, 'h-12 pr-10 md:h-11')}
            displayValue={(o: Option | null) => o?.label ?? ''}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={placeholder}
            autoComplete="off"
          />
          <ComboboxButton className="absolute inset-y-0 right-0 grid w-10 place-items-center text-muted">
            {isFetching ? <Spinner className="size-4" /> : <ChevronDown className="size-4" />}
          </ComboboxButton>
        </div>
        <ComboboxOptions
          anchor={{ to: 'bottom start', gap: 4 }}
          className="z-50 max-h-72 w-(--input-width) overflow-auto rounded-lg border border-line bg-canvas py-1 shadow-lg empty:invisible"
        >
          {data.map((o) => (
            <ComboboxOption key={o.value} value={o} className="cursor-pointer px-3 py-2.5 data-focus:bg-brand-soft">
              {o.label}
            </ComboboxOption>
          ))}
          {!isFetching && data.length === 0 && <p className="px-3 py-2.5 text-sm text-muted">No matches for “{debounced}”</p>}
        </ComboboxOptions>
      </Combobox>
    </Field>
  );
}
