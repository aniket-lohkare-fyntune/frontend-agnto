import type { ReactNode } from 'react';
import { Link, type To } from 'react-router';

export interface SummaryItem {
  value: ReactNode;
  /** Lower-case words after the value: "created", "won", "conversion". */
  label: string;
  /** Makes the figure a quiet link to the list behind it. */
  to?: To;
}

/**
 * A page's figures for this month on one quiet line: "This month · 42 created · 12 won · 60% conversion". At most
 * four items; it wraps on a phone. `children` (a link to the fuller view) goes at the end.
 */
export function PeriodSummary({ title = 'This month', items, children }: { title?: string; items: SummaryItem[]; children?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
      <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-muted">
        <span className="font-medium text-ink">{title}</span>
        {items.slice(0, 4).map((i) => (
          <span key={i.label} className="whitespace-nowrap">
            <span aria-hidden="true">· </span>
            {i.to ? (
              <Link to={i.to} className="underline decoration-dotted underline-offset-4 hover:decoration-solid">
                <span className="font-semibold tabular-nums text-ink">{i.value}</span> {i.label}
              </Link>
            ) : (
              <>
                <span className="font-semibold tabular-nums text-ink">{i.value}</span> {i.label}
              </>
            )}
          </span>
        ))}
      </p>
      {children}
    </div>
  );
}
