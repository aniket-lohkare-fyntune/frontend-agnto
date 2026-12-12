import type { TenantUsageRow } from './api';

export type SortKey = 'readings' | 'tokens' | 'emails' | 'sms' | 'storage' | 'staff' | 'staffUsers' | 'policies';
export type SortDir = 'asc' | 'desc';

export const SORT_LABEL: Record<SortKey, string> = {
  readings: 'OCR readings',
  tokens: 'OCR tokens',
  emails: 'Emails',
  sms: 'SMS',
  storage: 'Stored now',
  staff: 'Staff active in month',
  staffUsers: 'Staff users now',
  policies: 'Policies',
};

export const DEFAULT_SORT: { key: SortKey; dir: SortDir } = { key: 'tokens', dir: 'desc' };

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;
export const isMonth = (v?: string | null): v is string => !!v && MONTH.test(v);

/** The current month (`YYYY-MM`) in India time, the zone the server counts months in. */
export function currentMonth(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit' }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value;
  return `${get('year')}-${get('month')}`;
}

/** The last `count` months, newest first, for a month picker; a chosen month older than that is kept in the list. */
export function monthOptions(now: string, chosen?: string, count = 24): { value: string; label: string }[] {
  const months = Array.from({ length: count }, (_, i) => shiftMonth(now, -i));
  if (chosen && !months.includes(chosen)) months.push(chosen);
  return months.map((value) => ({ value, label: monthLabel(value, true) }));
}

/** The month `by` months after (negative: before) `month`. */
export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number);
  const index = y * 12 + (m - 1) + by;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

const label = new Intl.DateTimeFormat('en-IN', { month: 'short', year: 'numeric', timeZone: 'UTC' });
const longLabel = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
/** "Dec 2026" (or "December 2026" when `long`) from `YYYY-MM`. */
export function monthLabel(month: string, long = false): string {
  const [y, m] = month.split('-').map(Number);
  return (long ? longLabel : label).format(new Date(Date.UTC(y, m - 1, 1)));
}

/** The figure a column sorts on; unavailable tenants have none. */
export function sortValue(row: TenantUsageRow, key: SortKey): number | undefined {
  const u = row.usage;
  if (row.unavailable || !u) return undefined;
  switch (key) {
    case 'readings': return u.ocr.readings;
    case 'tokens': return u.ocr.inputTokens + u.ocr.outputTokens;
    case 'emails': return u.emails.total;
    case 'sms': return u.sms.total;
    case 'storage': return row.storageBytesTotal;
    case 'staff': return u.activity.activeStaff;
    case 'staffUsers': return row.staffUsers;
    case 'policies': return u.activity.policies;
  }
}

/** Rows by a column; unavailable tenants always last, ties by name. */
export function sortRows(rows: TenantUsageRow[], key: SortKey, dir: SortDir): TenantUsageRow[] {
  const sign = dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = sortValue(a, key);
    const y = sortValue(b, key);
    if (x === undefined || y === undefined) return x === y ? a.name.localeCompare(b.name) : x === undefined ? 1 : -1;
    return sign * (x - y) || a.name.localeCompare(b.name);
  });
}

/** Tenants whose name or code contains the word. */
export function searchRows(rows: TenantUsageRow[], q: string): TenantUsageRow[] {
  const needle = q.trim().toLowerCase();
  return needle ? rows.filter((r) => r.name.toLowerCase().includes(needle) || r.code.toLowerCase().includes(needle)) : rows;
}
