import type { DashboardRecap, RecapMetric, RecapMetricKey } from './types';
import { avgText, LABELS, SECTION_TITLES } from './recapLabels';

/** Shown as the hero cards above, so the scoreboard leaves them out. */
export const HERO_KEYS: RecapMetricKey[] = ['CALLS', 'ISSUED', 'COLLECTED'];

interface Row {
  key: string;
  label: string;
  value: string;
  /** Bar length and average tick, on the same scale. */
  total: number;
  average: number;
  mine?: string;
}

function rowsOf(metrics: RecapMetric[], teamScope: boolean): Row[] {
  const rows: Row[] = [];
  const due = metrics.find((m) => m.key === 'FOLLOW_UPS_DUE');
  for (const m of metrics) {
    if (HERO_KEYS.includes(m.key) || m.key === 'FOLLOW_UPS_DUE') continue;
    if (m.key === 'FOLLOW_UPS_DONE' && due) {
      // One row: "4 of 7" done of due, the bar against the average done.
      rows.push({ key: m.key, label: 'Follow-ups done', value: `${m.total} of ${due.total}`, total: m.total, average: m.average,
        mine: teamScope ? `${m.mine} of ${due.mine}` : undefined });
      continue;
    }
    rows.push({ key: m.key, label: LABELS[m.key], value: String(m.total), total: m.total, average: m.average,
      mine: teamScope ? String(m.mine) : undefined });
  }
  return rows;
}

/**
 * The rest of the day in one card: a row per metric with today's figure, a thin bar against the 6-day average (the
 * tick), and the average in words. Sections with nothing today fold into one closing line.
 */
export function RecapScoreboard({ recap }: { recap: DashboardRecap }) {
  const sections = recap.sections
    .map((s) => ({ key: s.key, title: SECTION_TITLES[s.key] ?? s.key, rows: rowsOf(s.metrics, recap.teamScope) }))
    .filter((s) => s.rows.length);
  const active = sections.filter((s) => s.rows.some((r) => r.total > 0));
  const quiet = sections.filter((s) => !s.rows.some((r) => r.total > 0));
  if (!sections.length) return null;
  return (
    <section aria-label="The rest of the day" className="rounded-xl border border-line p-4">
      <div className="flex flex-col gap-5">
        {active.map((s) => (
          <div key={s.key}>
            <h3 className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">{s.title}</h3>
            <ul className="flex flex-col gap-2.5">
              {s.rows.map((r) => <ScoreRow key={r.key} row={r} />)}
            </ul>
          </div>
        ))}
      </div>
      {quiet.length > 0 && (
        <p className={`text-sm text-muted ${active.length ? 'mt-5 border-t border-line pt-3' : ''}`}>
          Nothing yet today in {quiet.map((s) => s.title.toLowerCase()).join(', ')}.
        </p>
      )}
    </section>
  );
}

function ScoreRow({ row }: { row: Row }) {
  const scale = Math.max(row.total, row.average);
  const pct = (n: number) => (scale ? `${(n / scale) * 100}%` : '0%');
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 md:grid-cols-[11rem_4.5rem_minmax(0,1fr)]">
      <span className="truncate text-sm">{row.label}</span>
      <span className="text-right font-semibold tabular-nums md:text-left">{row.value}</span>
      <div className="col-span-2 flex items-center gap-3 md:col-span-1">
        <div aria-hidden className="relative h-1.5 flex-1 rounded-full bg-brand-soft">
          {row.total > 0 && <div className="h-full rounded-full bg-brand" style={{ width: pct(row.total) }} />}
          {row.average > 0 && <div className="absolute -top-1 h-3.5 w-0.5 -translate-x-1/2 rounded-full bg-ink" style={{ left: pct(row.average) }} />}
        </div>
        <span className="shrink-0 text-xs text-muted tabular-nums">
          avg {avgText(row.average)}{row.mine != null && <> · you {row.mine}</>}
        </span>
      </div>
    </li>
  );
}
