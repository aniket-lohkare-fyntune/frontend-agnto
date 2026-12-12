/**
 * Periods of the Performance page, worked out from ISO dates (YYYY-MM-DD) without time zones: the server sends IST
 * calendar days, so plain date arithmetic is exact. No imports, so node tests can load it as is.
 */

export type Grain = 'WEEK' | 'MONTH' | 'QUARTER' | 'YEAR' | 'FY';

export const GRAINS: { value: Grain; label: string }[] = [
  { value: 'WEEK', label: 'Week' },
  { value: 'MONTH', label: 'Month' },
  { value: 'QUARTER', label: 'Quarter' },
  { value: 'YEAR', label: 'Year' },
  { value: 'FY', label: 'FY' },
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const parts = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return { y, m, d };
};
const iso = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.toISOString().slice(0, 10);
};
const addMonths = (day: string, n: number) => {
  const { y, m, d } = parts(day);
  return iso(y, m + n, d);
};
const addDays = (day: string, n: number) => {
  const { y, m, d } = parts(day);
  return iso(y, m, d + n);
};

/** The financial year starting in April of `y`, as "2026-27". */
const fyName = (y: number) => `${y}-${String((y + 1) % 100).padStart(2, '0')}`;
/** The April year of the financial year holding a date. */
const fyStartYear = (day: string) => {
  const { y, m } = parts(day);
  return m >= 4 ? y : y - 1;
};

/** The first day of the period holding `day`, as the server's PerformanceGrain.start. */
export function periodStart(grain: Grain, day: string): string {
  const { y, m, d } = parts(day);
  switch (grain) {
    case 'WEEK': {
      const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
      return addDays(day, -((weekday + 6) % 7));
    }
    case 'MONTH':
      return iso(y, m, 1);
    case 'QUARTER': {
      const shifted = ((m - 4 + 12) % 12); // months since April
      return addMonths(iso(y, m, 1), -(shifted % 3));
    }
    case 'YEAR':
      return iso(y, 1, 1);
    case 'FY':
      return iso(fyStartYear(day), 4, 1);
  }
}

/** The first day of the period `n` periods after (or before, when negative) the one starting on `start`. */
export function stepPeriod(grain: Grain, start: string, n: number): string {
  switch (grain) {
    case 'WEEK':
      return addDays(start, 7 * n);
    case 'MONTH':
      return addMonths(start, n);
    case 'QUARTER':
      return addMonths(start, 3 * n);
    case 'YEAR':
    case 'FY':
      return addMonths(start, 12 * n);
  }
}

/** Financial quarter of a quarter start: April–June is Q1. */
const fyQuarter = (start: string) => Math.floor(((parts(start).m - 4 + 12) % 12) / 3) + 1;

/** A period's name in full: "Week of 3 Nov 2026", "Nov 2026", "Q3 FY 2026-27", "2026", "FY 2026-27". */
export function periodLabel(grain: Grain, start: string): string {
  const { y, m, d } = parts(start);
  switch (grain) {
    case 'WEEK':
      return `Week of ${d} ${MONTHS[m - 1]} ${y}`;
    case 'MONTH':
      return `${MONTHS[m - 1]} ${y}`;
    case 'QUARTER':
      return `Q${fyQuarter(start)} FY ${fyName(fyStartYear(start))}`;
    case 'YEAR':
      return String(y);
    case 'FY':
      return `FY ${fyName(y)}`;
  }
}

/** A period's name on a chart axis: "3 Nov", "Nov", "Q3 FY27", "2026", "FY27". */
export function shortLabel(grain: Grain, start: string): string {
  const { y, m, d } = parts(start);
  const fyEnd = (fyStartYear(start) + 1) % 100;
  switch (grain) {
    case 'WEEK':
      return `${d} ${MONTHS[m - 1]}`;
    case 'MONTH':
      return m === 1 ? `${MONTHS[0]} ${String(y % 100).padStart(2, '0')}` : MONTHS[m - 1];
    case 'QUARTER':
      return `Q${fyQuarter(start)} FY${String(fyEnd).padStart(2, '0')}`;
    case 'YEAR':
      return String(y);
    case 'FY':
      return `FY${String(fyEnd).padStart(2, '0')}`;
  }
}

/** "1–7 Oct", "28 Sep – 4 Oct", or "1 Oct 2025 – 7 Nov 2026" across years. */
export function rangeText(from: string, to: string): string {
  const a = parts(from);
  const b = parts(to);
  if (from === to) return `${a.d} ${MONTHS[a.m - 1]}`;
  if (a.y !== b.y) return `${a.d} ${MONTHS[a.m - 1]} ${a.y} – ${b.d} ${MONTHS[b.m - 1]} ${b.y}`;
  if (a.m === b.m) return `${a.d}–${b.d} ${MONTHS[a.m - 1]}`;
  return `${a.d} ${MONTHS[a.m - 1]} – ${b.d} ${MONTHS[b.m - 1]}`;
}

export interface PeriodInfo {
  grain: Grain;
  from: string;
  to: string;
  toDate: boolean;
  comparisonFrom: string;
  comparisonTo: string;
}

/** What a delta compares against: "vs 1–7 Oct" for a current period, else "vs Oct 2026". */
export function comparisonText(p: PeriodInfo): string {
  return p.toDate ? `vs ${rangeText(p.comparisonFrom, p.comparisonTo)}` : `vs ${periodLabel(p.grain, p.comparisonFrom)}`;
}

export type Direction = 'up' | 'down' | 'flat' | 'new';

/** Change from `previous` to `current`: a whole-number percentage, or "new" when there was nothing before. */
export function delta(current: number, previous: number): { direction: Direction; pct?: number } {
  if (current === previous) return { direction: 'flat', pct: 0 };
  if (previous === 0) return { direction: 'new' };
  const pct = Math.round(((current - previous) / previous) * 100);
  return { direction: current > previous ? 'up' : 'down', pct: Math.abs(pct) };
}

/** Change in percentage points between two 0–1 rates, rounded to one decimal; undefined when either is missing. */
export function pointsDelta(current?: number | null, previous?: number | null): number | undefined {
  if (current == null || previous == null) return undefined;
  return Math.round((current - previous) * 1000) / 10;
}

/** The page's tabs: figures for a period, or the in-force book today. */
export type PerformanceView = 'PERIOD' | 'PORTFOLIO';

/** The page's state as kept in the URL. */
export interface PerformanceState {
  view: PerformanceView;
  grain: Grain;
  /** Start of the shown period; undefined for the current one. */
  at?: string;
  group?: string;
  lob?: string;
  owner?: string;
  rankBy: RankBy;
}

export type RankBy = 'PREMIUM' | 'POLICIES' | 'CONVERSION' | 'RETENTION';
const RANK_BY: RankBy[] = ['PREMIUM', 'POLICIES', 'CONVERSION', 'RETENTION'];
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Reads the page state, dropping anything malformed (a hand-edited URL never breaks the page). */
export function readState(search: URLSearchParams): PerformanceState {
  const grain = GRAINS.some((g) => g.value === search.get('grain')) ? (search.get('grain') as Grain) : 'MONTH';
  const at = search.get('at') ?? undefined;
  const rankBy = RANK_BY.includes(search.get('rankBy') as RankBy) ? (search.get('rankBy') as RankBy) : 'PREMIUM';
  const lob = search.get('lob') || undefined;
  return {
    view: search.get('view') === 'portfolio' ? 'PORTFOLIO' : 'PERIOD',
    grain,
    at: at && DAY.test(at) ? periodStart(grain, at) : undefined,
    lob,
    group: lob ? undefined : search.get('group') || undefined,
    owner: search.get('owner') || undefined,
    rankBy,
  };
}

/** The URL query for a state; defaults are left out. */
export function writeState(state: PerformanceState): Record<string, string> {
  const out: Record<string, string> = {};
  if (state.view === 'PORTFOLIO') out.view = 'portfolio';
  if (state.grain !== 'MONTH') out.grain = state.grain;
  if (state.at) out.at = state.at;
  if (state.lob) out.lob = state.lob;
  else if (state.group) out.group = state.group;
  if (state.owner) out.owner = state.owner;
  if (state.rankBy !== 'PREMIUM') out.rankBy = state.rankBy;
  return out;
}
