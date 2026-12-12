/** The window of a page's period summary, as the summary endpoints take it (`period`, plus `from`/`to` for CUSTOM). */
export interface Period {
  period: 'TODAY' | 'WEEK' | 'MONTH' | 'CUSTOM';
  /** YYYY-MM-DD; CUSTOM only. */
  from?: string;
  /** YYYY-MM-DD, inclusive; CUSTOM only. */
  to?: string;
}

/** The servers' default: the 1st of this month to today (IST). */
export const DEFAULT_PERIOD: Period = { period: 'MONTH' };

/** The longest CUSTOM range the summary endpoints accept, in days (inclusive), as `KpiPeriod` on the server. */
export const MAX_PERIOD_DAYS = 366;

const dayNumber = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 86_400_000;
};

/** Why a CUSTOM range would be refused (reversed, or longer than MAX_PERIOD_DAYS), or undefined. */
export function periodProblem(p: Period): string | undefined {
  if (p.period !== 'CUSTOM' || !p.from || !p.to) return undefined;
  if (p.from > p.to) return 'Must be on or after From';
  if (dayNumber(p.to) - dayNumber(p.from) + 1 > MAX_PERIOD_DAYS) return `At most ${MAX_PERIOD_DAYS} days`;
  return undefined;
}

/**
 * Query params for a `…/summary` endpoint, or undefined while a CUSTOM range is incomplete or refused (so the
 * caller can hold the request: pass `enabled: !!periodQuery(p)`).
 */
export function periodQuery(p: Period): { period: Period['period']; from?: string; to?: string } | undefined {
  if (p.period !== 'CUSTOM') return { period: p.period };
  if (!p.from || !p.to || periodProblem(p)) return undefined;
  return { period: 'CUSTOM', from: p.from, to: p.to };
}
