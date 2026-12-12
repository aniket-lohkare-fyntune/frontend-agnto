import { useState, type ReactNode } from 'react';
import { Button } from '../../../../ui/Button';
import { FilterChips } from '../../../../ui/FilterChips';
import { PERIOD_LABEL, type OpsPeriod } from './api';

/** The look-back window of a background view: 24 hours, 7 days or 30 days. */
export function PeriodChips({ value, onChange }: { value: OpsPeriod; onChange: (period: OpsPeriod) => void }) {
  return (
    <div className="w-full sm:w-80">
      <FilterChips<OpsPeriod> label="Period" variant="segmented" value={value}
        onChange={(v) => v && onChange(v)}
        options={(Object.keys(PERIOD_LABEL) as OpsPeriod[]).map((p) => ({ value: p, label: PERIOD_LABEL[p] }))} />
    </div>
  );
}

/** A share as a whole percent, or a dash without a total. */
export const share = (part: number, total: number) => (total > 0 ? `${Math.round((part / total) * 100)}%` : '—');

/** Readable form of a JSON value: a master reference's text, else the value itself. */
export function valueText(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'object') {
    const ref = value as Record<string, unknown>;
    if (typeof ref.text === 'string') return ref.text;
    return JSON.stringify(value);
  }
  return String(value);
}

/**
 * A breakdown table capped at `cap` rows with a Show all toggle, for lists that grow with tenants or insurers.
 * Rows are buttons when `onPick` is given.
 */
export function CappedTable<T>({ label, rows, cap = 6, head, cells, rowKey, onPick, empty }: {
  label: string;
  rows: T[];
  cap?: number;
  head: string[];
  cells: (row: T) => ReactNode[];
  rowKey: (row: T) => string;
  onPick?: (row: T) => void;
  empty: string;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, cap);
  const grid = 'grid items-center gap-2 px-3';
  // Column count varies per table, so the template is inline (Tailwind cannot see generated class names).
  const style = { gridTemplateColumns: `minmax(0,1fr) repeat(${head.length - 1}, 4.5rem)` };
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-canvas">
      <div className="flex items-center justify-between border-b border-line px-3 py-2">
        <h3 className="text-sm font-semibold">{label}</h3>
        <span className="text-[13px] text-muted">{rows.length}</span>
      </div>
      {rows.length === 0 ? (
        <p className="px-3 py-4 text-sm text-muted">{empty}</p>
      ) : (
        <>
          <div className={`${grid} py-2 text-[13px] text-muted`} style={style}>
            {head.map((h, i) => <span key={h} className={i ? 'text-right' : ''}>{h}</span>)}
          </div>
          <ul className="divide-y divide-line border-t border-line">
            {shown.map((row) => {
              const content = cells(row).map((c, i) => (
                <span key={i} className={i ? 'text-right tabular-nums' : 'min-w-0 truncate'}>{c}</span>
              ));
              return (
                <li key={rowKey(row)}>
                  {onPick ? (
                    <button type="button" onClick={() => onPick(row)} style={style} className={`${grid} w-full py-2.5 text-left text-sm hover:bg-rail/60`}>{content}</button>
                  ) : (
                    <div style={style} className={`${grid} py-2.5 text-sm`}>{content}</div>
                  )}
                </li>
              );
            })}
          </ul>
          {rows.length > cap && (
            <div className="border-t border-line px-3 py-1">
              <Button variant="ghost" onClick={() => setAll((v) => !v)}>{all ? 'Show fewer' : `Show all ${rows.length}`}</Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
