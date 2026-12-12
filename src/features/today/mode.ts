export type DashboardMode = 'plan' | 'recap';

const KEY = 'brocore.dashboard.mode';
const TZ = 'Asia/Kolkata';

/** Switch hour used when the tenant has none set. */
export const DEFAULT_RECAP_FROM_HOUR = 17;

/** Hour of day (0-23) in India, whatever the browser's zone. */
export function istHour(now: Date): number {
  const h = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' }).format(now);
  return Number(h) % 24;
}

/** Calendar date (yyyy-mm-dd) in India. */
export function istDate(now: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** Before the tenant's switch hour the day is still being planned; from it, the day is recapped. */
export function defaultMode(now: Date, recapFromHour: number): DashboardMode {
  return istHour(now) >= recapFromHour ? 'recap' : 'plan';
}

function browserStorage(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

/** Today's manual choice if there is one, else the time-of-day default. Storage failures never throw. */
export function readMode(now: Date, recapFromHour: number, storage: Storage | undefined = browserStorage()): DashboardMode {
  try {
    const raw = storage?.getItem(KEY);
    if (raw) {
      const saved = JSON.parse(raw);
      if (saved && saved.date === istDate(now) && (saved.mode === 'plan' || saved.mode === 'recap')) return saved.mode;
    }
  } catch {
    // unreadable or blocked storage: fall through to the default
  }
  return defaultMode(now, recapFromHour);
}

export function saveMode(mode: DashboardMode, now: Date, storage: Storage | undefined = browserStorage()): void {
  try {
    storage?.setItem(KEY, JSON.stringify({ date: istDate(now), mode }));
  } catch {
    // choice just isn't remembered
  }
}
