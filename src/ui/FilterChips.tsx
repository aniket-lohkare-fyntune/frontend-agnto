import type { ReactNode } from 'react';

export interface FilterChipOption<V extends string> {
  value: V | undefined;
  label: string;
  /** Rows the list shows with this chip alone selected; shown as a badge. Only set it when the list matches exactly. */
  count?: number;
  /** Shown after the count, e.g. a rupee total. */
  extra?: ReactNode;
  /** Colours the count while it is above zero. */
  tone?: 'danger' | 'warn';
}

interface FilterChipsProps<V extends string> {
  value: V | undefined;
  onChange: (value: V | undefined) => void;
  options: FilterChipOption<V>[];
  label: string;
  variant?: 'chips' | 'underline' | 'segmented';
  wrap?: boolean;
}

const TONE = { danger: 'text-danger', warn: 'text-warn' };

/** Toggle chips that filter a list, optionally with a count on each. */
export function FilterChips<V extends string>({ value, onChange, options, label, variant = 'chips', wrap = false }: FilterChipsProps<V>) {
  return (
    <div role="group" aria-label={label} className={`flex ${wrap ? 'flex-wrap' : 'overflow-x-auto'} ${variant === 'segmented' ? 'rounded-lg bg-rail p-1' : variant === 'underline' ? 'gap-1' : 'gap-2'}`}>
      {options.map((o) => {
        const on = value === o.value;
        const ink = on ? 'opacity-90' : o.tone && o.count ? `font-semibold ${TONE[o.tone]}` : 'text-muted';
        return (
          <button
            key={o.value ?? 'all'}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            className={`flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap px-3 text-sm font-medium ${variant === 'underline'
              ? `min-h-12 border-b-2 ${on ? 'border-brand text-brand' : 'border-transparent text-muted hover:bg-rail'}`
              : variant === 'segmented'
                ? `min-h-10 flex-1 rounded-md md:min-h-9 ${on ? 'bg-canvas text-ink shadow-sm' : 'text-muted hover:text-ink'}`
                : `h-9 rounded-full px-4 ${on ? 'bg-brand text-brand-ink' : 'bg-rail hover:bg-line'}`}`}
          >
            {o.label}
            {o.count != null && <span className={`tabular-nums ${ink}`}>{o.count}</span>}
            {o.extra != null && <span className={`tabular-nums ${on ? 'opacity-90' : 'text-muted'}`}>· {o.extra}</span>}
          </button>
        );
      })}
    </div>
  );
}
