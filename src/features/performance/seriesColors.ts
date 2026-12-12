/**
 * Which categorical colour slot each split segment wears, and how long lists fold into "Other". Colours follow the
 * segment, never its rank in one chart: slots go out in the order of the caller's in-force book (largest first), so
 * Motor keeps its colour when the period, grain or measure changes. No imports, so node tests can load it.
 */

export const OTHER = 'OTHER';
/** Validated categorical slots (theme.css --chart-1 … --chart-6). */
export const SLOTS = 6;

/**
 * Slot index (0 to SLOTS − 1) per key, or -1 for the neutral "Other" colour. Keys are ranked by `bookOrder`
 * (portfolio, largest first), then any key the book lacks in `fallback` order; OTHER is always -1.
 */
export function assignSlots(bookOrder: string[], fallback: string[]): Map<string, number> {
  const ranked: string[] = [];
  for (const key of [...bookOrder, ...fallback]) {
    if (key !== OTHER && !ranked.includes(key)) ranked.push(key);
  }
  const slots = new Map<string, number>();
  ranked.forEach((key, i) => slots.set(key, i < SLOTS ? i : -1));
  slots.set(OTHER, -1);
  return slots;
}

/**
 * The first `n` items, plus one merged item for the rest. Nothing folds when only one item would go into it
 * (showing it beats an "Other" of one). Items should already be sorted, largest first.
 */
export function foldTop<T>(items: T[], n: number, merge: (rest: T[]) => T): T[] {
  if (items.length <= n + 1) return items;
  return [...items.slice(0, n), merge(items.slice(n))];
}

/**
 * For a chart: the first `n` items that have a colour slot, then one merged "Other" of the rest, including any item
 * without a slot (past the six colours), so nothing wears the Other grey under its own name.
 */
export function foldForChart<T>(items: T[], n: number, keyOf: (item: T) => string, slots: Map<string, number>,
  merge: (rest: T[]) => T): T[] {
  const coloured = items.filter((i) => keyOf(i) !== OTHER && (slots.get(keyOf(i)) ?? -1) >= 0);
  const kept = coloured.slice(0, n);
  const rest = items.filter((i) => !kept.includes(i));
  return rest.length ? [...kept, merge(rest)] : kept;
}
