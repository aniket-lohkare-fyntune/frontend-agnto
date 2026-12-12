const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const dateFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
const timeFmt = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit' });
const dayFmt = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });

export const money = (v?: number | null) => (v == null ? '—' : inr.format(v));
/** "66.7%" from a ratio; a dash when the API sent null or (null fields are omitted) nothing. */
export const percentText = (v?: number | null) => (v == null ? '—' : `${v.toFixed(1)}%`);
/** Rupees for axes and tight tiles: ₹950, ₹45K, ₹12.3 L, ₹3.4 Cr (Indian lakh and crore). */
export function compactMoney(v?: number | null): string {
  if (v == null) return '—';
  const sign = v < 0 ? '−' : '';
  const n = Math.abs(v);
  const short = (x: number) => String(Math.round(x * 10) / 10);
  if (n >= 1e7) return `${sign}₹${short(n / 1e7)} Cr`;
  if (n >= 1e5) return `${sign}₹${short(n / 1e5)} L`;
  if (n >= 1e3) return `${sign}₹${short(n / 1e3)}K`;
  return `${sign}₹${Math.round(n)}`;
}

/** "4.5" days from an average; a dash when the API sent null or nothing. */
export const daysText = (v?: number | null) => (v == null ? '—' : v.toFixed(1));
/**
 * Money held as a decimal string (e.g. "125000.5") so no float ever touches it. Returns the canonical form:
 * digits, optional single dot and at most `decimals` fraction digits, no leading zeros; '' for blank or junk.
 */
export function normaliseDecimal(text: string, decimals = 2): string {
  const cleaned = text.replace(/[^\d.]/g, '');
  if (!cleaned) return '';
  const [intRaw, ...rest] = cleaned.split('.');
  const intPart = intRaw.replace(/^0+(?=\d)/, '') || '0';
  const frac = rest.join('').slice(0, decimals);
  if (decimals === 0 || (!frac && !cleaned.includes('.'))) return intPart;
  return frac ? `${intPart}.${frac}` : intPart;
}

/** Indian digit grouping of a decimal string without converting to a number: "1250000.5" → "12,50,000.50". */
export function groupDecimal(value: string, decimals = 2): string {
  if (!value) return '';
  // Only canonical decimal strings are grouped; anything else is shown as is rather than throwing in BigInt.
  if (!/^\d+(\.\d*)?$/.test(value)) return value;
  const [intPart, frac = ''] = value.split('.');
  const grouped = BigInt(intPart || '0').toLocaleString('en-IN');
  if (decimals === 0) return grouped;
  return frac ? `${grouped}.${frac.padEnd(decimals, '0').slice(0, decimals)}` : grouped;
}

/** "₹12,50,000" / "₹12,50,000.50" from a decimal string; a dash when empty. */
export const moneyText = (v?: string | null) => (v ? `₹${groupDecimal(v, v.includes('.') ? 2 : 0)}` : '—');

/**
 * An amount in its currency: rupees (no code, or INR) as `moneyText`; a foreign ISO code (a travel policy's sum
 * insured currency) as "USD 1,00,000" with western grouping and paise-style decimals rounded half up to two places
 * (dropped when zero); any other code (OTHER) as the amount followed by "(foreign currency)". A dash when empty; a
 * value that is not a plain decimal is shown as is.
 */
export const currencyAmountText = (v?: string | null, currency?: string | null) => {
  if (!currency || currency === 'INR') return moneyText(v);
  if (!v) return '—';
  if (!/^\d+(\.\d*)?$/.test(v)) return v;
  const [intPart, frac = ''] = v.split('.');
  // Hundredths, rounded half up on the third decimal, in BigInt so large amounts keep every digit.
  const cents = BigInt(intPart || '0') * 100n + BigInt(frac.padEnd(2, '0').slice(0, 2)) + (Number(frac[2] ?? '0') >= 5 ? 1n : 0n);
  const whole = (cents / 100n).toLocaleString('en-US');
  const rest = cents % 100n;
  const amount = rest === 0n ? whole : `${whole}.${String(rest).padStart(2, '0')}`;
  return /^[A-Z]{3}$/.test(currency) && currency !== 'OTHER' ? `${currency} ${amount}` : `${amount} (foreign currency)`;
};

export const date = (v?: string | null) => (v ? dateFmt.format(new Date(v)) : '—');
/** A calendar date ('YYYY-MM-DD', no time or zone) as "8 Nov 2026"; no timezone shift. Instants keep using `date`. */
const plainFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export const plainDate = (v?: string | null) => {
  const m = v && /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  if (!m) return '—';
  const calendarDate = new Date(0);
  calendarDate.setUTCFullYear(+m[1], +m[2] - 1, +m[3]);
  return plainFmt.format(calendarDate);
};
export const dateTime = (v?: string | null) => (v ? `${dateFmt.format(new Date(v))}, ${timeFmt.format(new Date(v))}` : '—');
export const time = (v: string) => timeFmt.format(new Date(v));

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const DAY = 86_400_000;

/** Whole days from today to the given instant (negative = past). */
export function daysFrom(v: string, now = new Date()): number {
  return Math.round((startOfDay(new Date(v)) - startOfDay(now)) / DAY);
}

/** "Today, 4:30 pm" / "Tomorrow, 10:00 am" / "3 days overdue" / "Fri 24 Oct". */
export function when(v: string, now = new Date()): string {
  const days = daysFrom(v, now);
  if (days === 0) return `Today, ${time(v)}`;
  if (days === 1) return `Tomorrow, ${time(v)}`;
  if (days === -1) return `Yesterday, ${time(v)}`;
  if (days < 0) return `${-days} days overdue`;
  return dayFmt.format(new Date(v));
}

export function initials(name?: string | null): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

const IST_ZONE = 'Asia/Kolkata';
const istParts = new Intl.DateTimeFormat('en-CA', {
  timeZone: IST_ZONE, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
});

/** Value for <input type="datetime-local"> from an ISO instant, shown in IST whatever the device's zone. */
export function toLocalInput(v?: string | Date | null): string {
  if (!v) return '';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '';
  const p = Object.fromEntries(istParts.formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/** ISO instant from a datetime-local value, read as IST (+05:30, no daylight saving). Blank, invalid or non-existent (30 Feb, 24:00) gives undefined. */
export function fromLocalInput(v?: string | null): string | undefined {
  const m = v ? /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(v) : null;
  if (!m) return undefined;
  const [y, mo, d, h, mi, sec] = m.slice(1).map((x) => (x === undefined ? 0 : Number(x)));
  const wall = new Date(Date.UTC(y, mo - 1, d, h, mi, sec));
  // Rolled-over parts (month 13, 30 Feb, hour 24) show up as a different wall time.
  if (wall.getUTCFullYear() !== y || wall.getUTCMonth() !== mo - 1 || wall.getUTCDate() !== d || h > 23 || mi > 59 || sec > 59) return undefined;
  return new Date(wall.getTime() - 330 * 60_000).toISOString();
}

/** Digits only, with Indian 10-digit numbers getting the 91 prefix WhatsApp needs. */
export function whatsappNumber(mobile: string): string {
  const digits = mobile.replace(/\D/g, '');
  return digits.length === 10 ? `91${digits}` : digits;
}

/** Turns blank strings into undefined so optional API fields are omitted rather than sent empty. */
export function compact<T extends object>(obj: T): T {
  return Object.fromEntries(
    Object.entries(obj).filter(([, v]) => v !== '' && v !== undefined && v !== null && !(typeof v === 'number' && Number.isNaN(v))),
  ) as T;
}

/** A count in short form: 950, 1.2K, 3.4M, 2B. Whole numbers below a thousand. */
export function compactCount(v?: number | null): string {
  if (v == null) return '—';
  const units = ['', 'K', 'M', 'B'];
  const shown = (x: number, i: number) => (i === 0 ? Math.round(x) : Math.round(x * 10) / 10);
  let n = Math.abs(v);
  let i = 0;
  // A value that rounds up to 1000 moves to the next unit: 999,950 is 1M, not 1000K.
  while (i < units.length - 1 && shown(n, i) >= 1000) { n /= 1000; i++; }
  return `${v < 0 ? '−' : ''}${shown(n, i)}${units[i]}`;
}

/** A file size: 512 B, 1.5 KB, 12 MB, 3.2 GB (1024 steps). */
export function bytesText(v?: number | null): string {
  if (v == null) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const shown = (x: number, i: number) => (i === 0 ? Math.round(x) : Math.round(x * 10) / 10);
  let n = Math.abs(v);
  let i = 0;
  // A value that rounds up to 1024 moves to the next unit: never "1024 KB".
  while (i < units.length - 1 && shown(n, i) >= 1024) { n /= 1024; i++; }
  return `${v < 0 ? '−' : ''}${shown(n, i)} ${units[i]}`;
}
