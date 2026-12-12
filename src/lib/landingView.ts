import { useCallback, useState } from 'react';

/** A queue tab and how many items it holds (undefined while not counted). */
export interface ViewCount<V extends string> {
  value: V;
  count?: number;
}

/**
 * The tab a queue opens on: the usual one (`base`, e.g. "My cases") when it holds something, else the first non-empty
 * of `fallbacks` in order, else `base` anyway. A manager who handles nothing lands on Team or All instead of an empty view.
 */
export function landingView<V extends string>(base: V, counts: ViewCount<V>[], fallbacks: V[]): V {
  const count = (v: V) => counts.find((c) => c.value === v)?.count ?? 0;
  if (count(base) > 0) return base;
  return fallbacks.find((v) => count(v) > 0) ?? base;
}

/**
 * Whether a queue page may pick its landing tab: only on a bare URL. Any tab, search or filter in the URL is an explicit
 * choice, and the tab counts ignore filters anyway, so such a visit keeps the usual tab.
 */
export const mayLand = (params: URLSearchParams): boolean => params.toString() === '';

/**
 * The landing tab of a queue page whose tab lives in the URL. It is chosen once per visit, and only when the URL was
 * bare on arrival (`explicit` = `!mayLand(params)`, read on mount only), so an explicit choice is never overridden and a
 * later count change never moves the user. The page calls `offer(counts)` when its tab counts first arrive (`offer([])`
 * on the first failed attempt, to keep `base`) and `settle()` on every user-driven URL change (tab, search, filter),
 * which locks the tab shown at that moment, even before the counts arrive.
 * `pending` is true until the choice is made, so the page can hold its empty state rather than flash the wrong tab.
 */
export function useLandingView<V extends string>(base: V, explicit: boolean, fallbacks: V[]) {
  const [fixed, setFixed] = useState<V | undefined>(() => (explicit ? base : undefined));
  // Pass `fallbacks` as a module constant so `offer` stays stable.
  const offer = useCallback((counts: ViewCount<V>[]) => setFixed((f) => f ?? landingView(base, counts, fallbacks)), [base, fallbacks]);
  const settle = useCallback(() => setFixed((f) => f ?? base), [base]);
  return { view: fixed ?? base, pending: fixed === undefined, offer, settle };
}
