import { useEffect } from 'react';
import { useSearchParams } from 'react-router';
import { useMe } from '../../../lib/auth';
import type { CaseInStageSort, CaseQueueFilters } from '../types';

const KEYS: (keyof CaseQueueFilters)[] = ['view', 'pendingWith', 'insurerId', 'lob', 'ownerId', 'ownerName', 'ops', 'minDays'];
const STORE = 'brocore.caseQueue.filters';

const read = (store: string) => {
  try {
    return localStorage.getItem(store);
  } catch {
    return null;
  }
};
const write = (store: string, search: string) => {
  try {
    localStorage.setItem(store, search);
  } catch {
    /* private mode: filters just aren't remembered */
  }
};

/**
 * Queue filters live in the URL (Back, refresh and shared links keep them) and are remembered per browser (S6.1):
 * opening Proposals without any filter brings back the last ones used. Kept per tenant and user, so a shared
 * device never carries one user's filters (insurers, owners) into another's queue.
 */
export function useCaseQueueFilters() {
  const [params, setParams] = useSearchParams();
  const me = useMe();
  const store = `${STORE}.${me.tenantId}.${me.user.id}`;
  const filters = Object.fromEntries(KEYS.map((k) => [k, params.get(k) ?? undefined]).filter(([, v]) => v)) as CaseQueueFilters;
  const sort = params.get('inStageSort');
  const inStageSort: CaseInStageSort | undefined = sort === 'asc' || sort === 'desc' ? sort : undefined;
  const empty = !inStageSort && KEYS.every((k) => !params.get(k));

  useEffect(() => {
    if (!empty) return;
    const saved = read(store);
    if (saved) setParams(new URLSearchParams(saved), { replace: true });
    // Only when the page opens without filters.
  }, []);

  const setFilters = (next: CaseQueueFilters) => {
    const p = new URLSearchParams();
    for (const k of KEYS) if (next[k]) p.set(k, String(next[k]));
    write(store, p.toString());
    if (inStageSort) p.set('inStageSort', inStageSort);
    setParams(p, { replace: true });
  };

  const setInStageSort = (direction?: CaseInStageSort) => {
    const next = new URLSearchParams(params);
    if (direction) next.set('inStageSort', direction);
    else next.delete('inStageSort');
    setParams(next, { replace: true });
  };

  return { filters, setFilters, inStageSort, setInStageSort, patch: (part: CaseQueueFilters) => setFilters({ ...filters, ...part }) };
}
