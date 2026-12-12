/**
 * A preview of the installments the server will create from a premium schedule (PremiumDueServiceImpl.installments).
 * The server stays authoritative; this only lets the form show "12 installments until …" while it is filled.
 */

export const FREQUENCY_MONTHS: Record<string, number> = { SINGLE: 0, MONTHLY: 1, QUARTERLY: 3, HALF_YEARLY: 6, ANNUAL: 12 };

const parse = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return { y, m, d };
};
const iso = (y: number, m: number, d: number) => `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const isDate = (v?: string): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** `LocalDate.plusMonths`: the same day of month, clamped to the month's last day. */
export function addMonths(date: string, months: number): string {
  const { y, m, d } = parse(date);
  const total = y * 12 + (m - 1) + months;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return iso(year, month, Math.min(d, last));
}

export function addDays(date: string, days: number): string {
  const { y, m, d } = parse(date);
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/** The insurer's usual next due date: one payment period after the current one. */
export function suggestNextDue(currentDueOn: string, frequency: string): string | undefined {
  const months = FREQUENCY_MONTHS[frequency];
  return isDate(currentDueOn) && months ? addMonths(currentDueOn, months) : undefined;
}

export interface SchedulePreviewInput {
  paymentFrequencyCode: string;
  paymentTerm: string;
  paymentTermYears?: string | number;
  currentDueOn: string;
  nextDueOn?: string;
}

/** The due dates the schedule produces, or undefined while it is incomplete. */
export function previewDueDates(s: SchedulePreviewInput, coverStart?: string, coverEnd?: string): string[] | undefined {
  const months = FREQUENCY_MONTHS[s.paymentFrequencyCode];
  if (months === undefined || !isDate(s.currentDueOn)) return undefined;
  if (months === 0) return [s.currentDueOn];
  if (!isDate(coverStart) || !isDate(coverEnd) || !isDate(s.nextDueOn) || s.nextDueOn <= s.currentDueOn) return undefined;
  let until = addDays(coverEnd, 1);
  if (s.paymentTerm === 'LIMITED') {
    const years = Number(s.paymentTermYears);
    if (!Number.isInteger(years) || years < 1) return undefined;
    until = addMonths(coverStart, years * 12);
  }
  if (s.currentDueOn < coverStart || s.currentDueOn >= until) return undefined;
  const dates = [s.currentDueOn];
  for (let i = 0; dates.length < 1800; i++) {
    if (addMonths(s.currentDueOn, months * (i + 1)) >= until) break;
    const due = addMonths(s.nextDueOn, months * i);
    if (due >= until) break;
    dates.push(due);
  }
  return dates;
}
