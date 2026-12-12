import { BarChart3, Table2 } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';

export interface LegendItem {
  key: string;
  label: string;
  color: string;
  /** Hatched swatch, for "so far" marks. */
  pattern?: boolean;
}

interface ChartCardProps {
  title: string;
  subtitle?: ReactNode;
  /** Controls in the card header, e.g. a measure toggle. */
  actions?: ReactNode;
  legend?: LegendItem[];
  /** The chart. */
  children: ReactNode;
  /** The same figures as a table, for screen readers, print and anyone who prefers numbers. */
  table: ReactNode;
  /** Shown under the chart, e.g. a "Show all" list or a note. */
  footer?: ReactNode;
}

/** A chart in a card: title, legend, a Chart / Table switch, and the chart or its table. */
export function ChartCard({ title, subtitle, actions, legend, children, table, footer }: ChartCardProps) {
  const [view, setView] = useState<'chart' | 'table'>('chart');
  const id = useId();
  return (
    <section aria-labelledby={`${id}-t`} className="flex min-w-0 flex-col gap-3 rounded-xl border border-line p-4">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 id={`${id}-t`} className="font-medium">{title}</h3>
          {subtitle && <p className="text-[13px] text-muted">{subtitle}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {actions}
          <ViewSwitch view={view} onChange={setView} />
        </div>
      </header>
      {legend && legend.length > 1 && view === 'chart' && <Legend items={legend} />}
      <div className="min-w-0">{view === 'chart' ? children : <div className="overflow-x-auto">{table}</div>}</div>
      {footer}
    </section>
  );
}

function ViewSwitch({ view, onChange }: { view: 'chart' | 'table'; onChange: (v: 'chart' | 'table') => void }) {
  const button = (v: 'chart' | 'table', label: string, Icon: typeof Table2) => (
    <button
      type="button"
      aria-pressed={view === v}
      aria-label={label}
      title={label}
      onClick={() => onChange(v)}
      className={`grid size-8 place-items-center rounded-md ${view === v ? 'bg-rail text-ink' : 'text-muted hover:bg-rail'}`}
    >
      <Icon className="size-4" />
    </button>
  );
  return (
    <div className="flex rounded-lg border border-line p-0.5">
      {button('chart', 'Show chart', BarChart3)}
      {button('table', 'Show table', Table2)}
    </div>
  );
}

/** Swatch and label per series; the label is ink, the swatch carries identity. */
export function Legend({ items }: { items: LegendItem[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
      {items.map((i) => (
        <li key={i.key} className="flex min-w-0 items-center gap-1.5">
          <Swatch color={i.color} pattern={i.pattern} />
          <span className="truncate" title={i.label}>{i.label}</span>
        </li>
      ))}
    </ul>
  );
}

export function Swatch({ color, pattern }: { color: string; pattern?: boolean }) {
  return (
    <span
      aria-hidden
      className="inline-block size-3 shrink-0 rounded-[3px]"
      style={pattern
        ? { backgroundImage: `repeating-linear-gradient(135deg, ${color} 0 2px, transparent 2px 4px)`, boxShadow: `inset 0 0 0 1px ${color}` }
        : { backgroundColor: color }}
    />
  );
}

/** A compact table for a chart's figures: first column is the row label, the rest right-aligned numbers. */
export function DataTable({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <table className="w-full min-w-max text-left text-sm">
      <thead>
        <tr className="border-b border-line text-[13px] text-muted">
          {head.map((h, i) => <th key={h} scope="col" className={`py-2 pr-4 font-medium ${i ? 'text-right' : ''}`}>{h}</th>)}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={String(r[0])} className="border-b border-line last:border-0">
            {r.map((cell, i) => (
              i === 0
                ? <th key={i} scope="row" className="max-w-[14rem] truncate py-2 pr-4 font-normal" title={String(cell)}>{cell}</th>
                : <td key={i} className="py-2 pr-4 text-right tabular-nums">{cell}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Stands in for a chart with nothing to plot, at the chart's height so the layout doesn't jump. */
export function ChartEmpty({ children, className = 'h-56' }: { children: ReactNode; className?: string }) {
  return <div className={`grid place-items-center px-6 text-center text-sm text-muted ${className}`}>{children}</div>;
}
