import { Link } from 'react-router';

export interface AgendaItem {
  key: string;
  label: string;
  count: number;
  /** Shown after the count, e.g. a rupee total. */
  extra?: string;
  tone?: 'danger' | 'warn';
  /** Id of the section on this page to scroll to. */
  target?: string;
  /** A list elsewhere that opens filtered to exactly this count. */
  to?: string;
}

const TONE = { danger: 'text-danger', warn: 'text-warn' };
const CHIP = 'inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-line bg-canvas px-4 text-sm font-medium hover:bg-rail';

/**
 * The day's to-do at a glance: one chip per kind of work that has something waiting, each jumping to its section
 * (or its list). Chips at zero are left out; with nothing waiting the row is not shown at all.
 */
export function AgendaChips({ items }: { items: AgendaItem[] }) {
  const shown = items.filter((i) => i.count > 0);
  if (!shown.length) return null;
  const jump = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return (
    <nav aria-label="Today's agenda" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:px-0">
      {shown.map((i) => {
        const body = (
          <>
            <span className={`tabular-nums font-semibold ${i.tone ? TONE[i.tone] : 'text-ink'}`}>{i.count}</span>
            {i.label}
            {i.extra && <span className="tabular-nums text-muted">· {i.extra}</span>}
          </>
        );
        return i.to ? (
          <Link key={i.key} to={i.to} className={CHIP}>{body}</Link>
        ) : (
          <button key={i.key} type="button" onClick={() => i.target && jump(i.target)} className={CHIP}>{body}</button>
        );
      })}
    </nav>
  );
}
