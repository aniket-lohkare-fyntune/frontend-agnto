import { Combobox, ComboboxButton, ComboboxInput, ComboboxOption, ComboboxOptions } from '@headlessui/react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useController, useFormContext, type Control, type FieldValues, type Path, type RegisterOptions } from 'react-hook-form';
import { isLobOffered, LOB, LOB_GROUP, lobsByGroup, type Lob, type LobGroup } from '../../../lib/enums';
import { Field } from '../../../ui/Field';
import { Sheet } from '../../../ui/Sheet';
import { controlClass } from '../../../ui/TextInput';

interface LobPickerProps<T extends FieldValues> {
  control: Control<T>;
  name: Path<T>;
  label: string;
  rules?: RegisterOptions<T, Path<T>>;
  hint?: string;
}

/**
 * Picks a LOB from the offered ones, grouped and searchable (there are about forty). A value that is no longer
 * offered (an existing lead's) still shows and stays selectable. Phones get a full-height sheet with the search
 * focused; from md up it is a type-ahead dropdown (arrow keys move, Enter selects).
 */
export function LobPicker<T extends FieldValues>({ control, name, label, rules, hint }: LobPickerProps<T>) {
  const { field, fieldState } = useController({ control, name, rules });
  const { trigger } = useFormContext<T>();
  const value = (field.value || null) as Lob | null;
  const desktop = useDesktop();
  const [query, setQuery] = useState('');
  const [sheetOpen, setSheetOpen] = useState(false);
  const groups = useMemo(() => lobsByGroup((lob) => isLobOffered(lob) || lob === value), [value]);
  const shown = useMemo(() => filterGroups(groups, query), [groups, query]);
  const error = fieldState.error?.message;

  const pick = (lob: Lob | null) => {
    field.onChange(lob ?? '');
    setQuery('');
    setSheetOpen(false);
  };

  const handleClose = () => {
    setQuery('');
    field.onBlur();
    void trigger(name);
  };
  
  const options = (
    <>
      {shown.map(([group, lobs]) => (
        <div key={group} role="group" aria-label={LOB_GROUP[group]}>
          <p aria-hidden className="px-3 pt-3 pb-1 text-xs font-semibold tracking-wide text-muted uppercase">
            {LOB_GROUP[group]}
          </p>
          {lobs.map((lob) => (
            <ComboboxOption
              key={lob}
              value={lob}
              className="group flex min-h-12 cursor-pointer items-center justify-between gap-3 px-3 py-2.5 data-focus:bg-brand-soft md:min-h-0"
            >
              <span>
                {LOB[lob]}
                {!isLobOffered(lob) && <span className="block text-[13px] text-muted">No longer offered for new leads</span>}
              </span>
              <Check className="invisible size-4 shrink-0 text-brand group-data-selected:visible" />
            </ComboboxOption>
          ))}
        </div>
      ))}
      {shown.length === 0 && <p className="px-3 py-3 text-sm text-muted">No line of business matches “{query}”</p>}
    </>
  );

  if (desktop) {
    return (
      <Field label={label} htmlFor={name} required={!!rules?.required} error={error} hint={hint}>
        <Combobox value={value} onChange={pick} onClose={handleClose} immediate>
          <div className="relative">
            <ComboboxInput
              id={name}
              aria-invalid={!!error || undefined}
              className={controlClass(!!error, 'h-11 pr-10')}
              displayValue={(lob: Lob | null) => (lob ? LOB[lob] : '')}
              onChange={(e) => setQuery(e.target.value)}
              onBlur={handleClose}
              placeholder="Search, for example car or health"
              autoComplete="off"
            />
            <ComboboxButton className="absolute inset-y-0 right-0 grid w-10 place-items-center text-muted" aria-label={`Show ${label.toLowerCase()} options`}>
              <ChevronDown className="size-4" />
            </ComboboxButton>
          </div>
          <ComboboxOptions
            anchor={{ to: 'bottom start', gap: 4 }}
            className="z-50 max-h-80 w-(--input-width) overflow-auto rounded-lg border border-line bg-canvas pb-1 shadow-lg outline-none empty:invisible"
          >
            {options}
          </ComboboxOptions>
        </Combobox>
      </Field>
    );
  }

  return (
    <Field label={label} htmlFor={name} required={!!rules?.required} error={error} hint={hint}>
      <button
        id={name}
        type="button"
        aria-haspopup="dialog"
        aria-invalid={!!error || undefined}
        onClick={() => setSheetOpen(true)}
        className={controlClass(!!error, 'flex h-12 items-center justify-between text-left')}
      >
        <span className={value ? '' : 'text-muted/80'}>{value ? LOB[value] : 'Choose a line of business'}</span>
        <ChevronDown className="size-4 text-muted" />
      </button>
      <Sheet 
        open={sheetOpen} 
        onClose={() => {
          pick(value);
          field.onBlur();
          void trigger(name);
        }} 
        title={label}>
        <Combobox value={value} onChange={pick}>
          <div className="sticky -top-4 z-10 -mx-4 -mt-4 bg-canvas px-4 pt-4 pb-2">
            <label className="relative block">
              <span className="sr-only">Search lines of business</span>
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
              <ComboboxInput
                data-autofocus
                className={controlClass(false, 'h-12 pl-9')}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search, for example car or health"
                autoComplete="off"
              />
            </label>
          </div>
          <ComboboxOptions static className="-mx-4 outline-none">
            {options}
          </ComboboxOptions>
        </Combobox>
      </Sheet>
    </Field>
  );
}

/** Keeps groups in order and drops LOBs whose label (or group name) does not contain the query. */
function filterGroups(groups: [LobGroup, Lob[]][], query: string): [LobGroup, Lob[]][] {
  const needle = query.trim().toLowerCase();
  if (!needle) return groups;
  return groups
    .map(([group, lobs]): [LobGroup, Lob[]] => [
      group,
      LOB_GROUP[group]?.toLowerCase().includes(needle) ? lobs : lobs.filter((lob) => (LOB[lob] ?? lob).toLowerCase().includes(needle)),
    ])
    .filter(([, lobs]) => lobs.length > 0);
}

const DESKTOP = '(min-width: 768px)';

function useDesktop() {
  const [desktop, setDesktop] = useState(() => typeof window !== 'undefined' && window.matchMedia(DESKTOP).matches);
  useEffect(() => {
    const media = window.matchMedia(DESKTOP);
    const update = () => setDesktop(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  return desktop;
}
