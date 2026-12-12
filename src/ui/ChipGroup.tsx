import type { Option } from './SelectField';

interface ChipGroupProps<V extends string> {
  options: Option<V>[];
  value: V | undefined;
  onChange: (value: V) => void;
  label: string;
}

/** Single-choice chips; quicker than a dropdown when there are a handful of options. */
export function ChipGroup<V extends string>({ options, value, onChange, label }: ChipGroupProps<V>) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={`h-10 rounded-full border px-4 text-sm font-medium transition-colors ${on ? 'border-brand bg-brand text-brand-ink' : 'border-line text-ink hover:bg-rail'}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
