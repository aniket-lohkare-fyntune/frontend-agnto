import { useSearchParams } from 'react-router';
import type { LeadFilters } from './types';

const KEYS: (keyof LeadFilters)[] = ['stage', 'attention', 'lob', 'priority', 'followUpDueBy'];

/** Filters live in the URL so Back, refresh and shared links keep them. */
export function useLeadFilters() {
  const [params, setParams] = useSearchParams();
  const filters = Object.fromEntries(KEYS.map((k) => [k, params.get(k) ?? undefined]).filter(([, v]) => v)) as LeadFilters;

  const setFilters = (next: LeadFilters) => {
    const p = new URLSearchParams();
    for (const k of KEYS) if (next[k]) p.set(k, String(next[k]));
    setParams(p, { replace: true });
  };

  return { filters, setFilters, patch: (part: LeadFilters) => setFilters({ ...filters, ...part }) };
}
