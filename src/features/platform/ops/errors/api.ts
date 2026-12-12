import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api } from '../../../../lib/api';

export type ErrorPeriod = '24h' | '7d' | '30d';
export type StatusClass = '5xx' | '4xx';

/** Every occurrence of the same error code, exception, method + route and status. */
export interface ErrorGroup {
  fingerprint: string;
  code: string;
  exceptionClass: string;
  method?: string;
  /** Handler pattern, e.g. /api/v1/leads/{id}; missing when no handler matched. */
  route?: string;
  status: number;
  count: number;
  tenantCount: number;
  firstSeen: string;
  lastSeen: string;
  lastRef?: string;
  lastMessage?: string;
}

export interface ErrorOccurrence {
  id: string;
  ref?: string;
  fingerprint: string;
  occurredAt: string;
  tenantId?: string;
  tenantName?: string;
  tenantCode?: string;
  userId?: string;
  method?: string;
  route?: string;
  status: number;
  code: string;
  exceptionClass: string;
  message?: string;
  stackFrames: string[];
  appVersion?: string;
  traceId?: string;
}

export interface ErrorTenant {
  id: string;
  name: string;
  code: string;
  count: number;
}

interface Inbox {
  groups: ErrorGroup[];
  hasMore: boolean;
}

interface GroupDetail {
  group: ErrorGroup;
  occurrences: ErrorOccurrence[];
  hasMore: boolean;
}

const BASE = '/platform/ops/errors';
const INBOX_PAGE = 30;
const OCCURRENCE_PAGE = 20;
const keys = { errors: ['ops', 'errors'] as const };

export function useErrorInbox(period: ErrorPeriod, tenantId?: string, statusClass?: StatusClass) {
  return useInfiniteQuery({
    queryKey: [...keys.errors, 'inbox', period, tenantId, statusClass],
    gcTime: 0,
    initialPageParam: 0,
    placeholderData: keepPreviousData,
    queryFn: ({ pageParam, signal }) =>
      api<Inbox>(BASE, { signal, query: { period, tenantId, statusClass, limit: INBOX_PAGE, offset: pageParam } }),
    getNextPageParam: (last, pages) => (last.hasMore ? pages.length * INBOX_PAGE : undefined),
  });
}

export function useErrorGroup(fingerprint: string | undefined, period: ErrorPeriod, tenantId?: string) {
  return useInfiniteQuery({
    queryKey: [...keys.errors, 'group', fingerprint, period, tenantId],
    enabled: !!fingerprint,
    gcTime: 0,
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) =>
      api<GroupDetail>(`${BASE}/groups/${fingerprint}`, { signal, query: { period, tenantId, limit: OCCURRENCE_PAGE, offset: pageParam } }),
    getNextPageParam: (last, pages) => (last.hasMore ? pages.length * OCCURRENCE_PAGE : undefined),
  });
}

/** The errors recorded under a reference a user quoted; empty when none was. */
export function useErrorRef(ref: string | undefined) {
  return useQuery({
    queryKey: [...keys.errors, 'ref', ref],
    enabled: !!ref,
    retry: false,
    queryFn: ({ signal }) => api<ErrorOccurrence[]>(`${BASE}/refs/${encodeURIComponent(ref!)}`, { signal }),
  });
}

export function useErrorTenants(period: ErrorPeriod) {
  return useQuery({
    queryKey: [...keys.errors, 'tenants', period],
    queryFn: ({ signal }) => api<ErrorTenant[]>(`${BASE}/tenants`, { signal, query: { period } }),
  });
}

/** "com.fyntune.brocore.Foo$Bar" → "Foo$Bar". */
export const shortClass = (name: string) => name.slice(name.lastIndexOf('.') + 1);

/** "just now", "12 min ago", "5 h ago", "3 d ago". */
export function ago(iso: string, now = Date.now()): string {
  const minutes = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.round(hours / 24)} d ago`;
}
