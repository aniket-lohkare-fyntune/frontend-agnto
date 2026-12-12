import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import type { PerformanceState } from './grain';
import type { Leaderboard, PerformanceFunnel, PerformanceTrend, Portfolio } from './types';

/** The filter every section shares; the period parts only where the endpoint takes them. */
const filter = (s: PerformanceState) => ({ group: s.group, lob: s.lob, owner: s.owner });
const period = (s: PerformanceState) => ({ grain: s.grain, at: s.at });

/** Each section loads and fails on its own; the old figures stay up while a new period loads. */
export function usePerformanceTrend(s: PerformanceState, enabled: boolean) {
  const query = { ...period(s), ...filter(s) };
  return useQuery({
    queryKey: ['performance', 'trend', query],
    queryFn: ({ signal }) => api<PerformanceTrend>('/performance/trend', { query, signal }),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useFunnel(s: PerformanceState, enabled: boolean) {
  const query = { ...period(s), ...filter(s) };
  return useQuery({
    queryKey: ['performance', 'funnel', query],
    queryFn: ({ signal }) => api<PerformanceFunnel>('/performance/funnel', { query, signal }),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function usePortfolio(s: PerformanceState, enabled: boolean) {
  const query = filter(s);
  return useQuery({
    queryKey: ['performance', 'portfolio', query],
    queryFn: ({ signal }) => api<Portfolio>('/performance/portfolio', { query, signal }),
    enabled,
    placeholderData: keepPreviousData,
  });
}

/** Pages of the leaderboard (LEADERBOARD_PAGE rows each); the owner filter never applies, it ranks the whole team. */
export const LEADERBOARD_PAGE = 10;

export function useLeaderboard(s: PerformanceState, q: string, enabled: boolean) {
  const query = { ...period(s), group: s.group, lob: s.lob, rankBy: s.rankBy, q: q || undefined };
  return useInfiniteQuery({
    queryKey: ['performance', 'leaderboard', query],
    queryFn: ({ signal, pageParam }) =>
      api<Leaderboard>('/performance/leaderboard', { query: { ...query, limit: LEADERBOARD_PAGE, offset: pageParam }, signal }),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((n, p) => n + p.rows.length, 0);
      return loaded < last.matched ? loaded : undefined;
    },
    enabled,
    placeholderData: keepPreviousData,
  });
}
