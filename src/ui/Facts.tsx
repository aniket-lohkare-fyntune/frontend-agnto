import type { ReactNode } from 'react';

export type FactRow = [label: string, value: ReactNode];

/** Read-only label/value pairs in a grid: two columns on phones, three from md up. Empty values show a dash. */
export function Facts({ rows, cols = 3 }: { rows: FactRow[]; cols?: 2 | 3 }) {
  return (
    <dl className={`grid grid-cols-2 gap-x-4 gap-y-4 ${cols === 3 ? 'md:grid-cols-3' : ''}`}>
      {rows.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-[13px] text-muted">{k}</dt>
          <dd className="mt-0.5 break-words font-medium">{v === undefined || v === null || v === '' || v === false ? '—' : v}</dd>
        </div>
      ))}
    </dl>
  );
}
