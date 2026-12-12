import { useQuery } from '@tanstack/react-query';
import { api } from '../../lib/api';
import type { DashboardRecap } from './types';

/** `GET /dashboard/recap?date=`: the day's counts (and the 6-day average) for the sections the user may see. */
export function useRecap(date: string) {
  return useQuery({
    queryKey: ['dashboard', 'recap', date],
    queryFn: ({ signal }) => api<DashboardRecap>('/dashboard/recap', { query: { date }, signal }),
  });
}
