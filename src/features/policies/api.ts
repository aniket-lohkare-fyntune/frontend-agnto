import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Page } from '../../lib/api';
import { caseKeys, isStale } from '../cases/api';
import { periodQuery, type Period } from '../../lib/period';
import type { BookPolicyInput, CorrectPolicyInput, PolicyDetail, PolicyFilters, PolicyKpis, PolicyStatusCounts, PolicySummary, ReinstatePolicyInput, Reinstatement, ReinstatementResult } from './types';

export const policyKeys = {
  all: ['policies'] as const,
  list: (f: PolicyFilters) => ['policies', 'list', f] as const,
  detail: (id: string) => ['policies', 'detail', id] as const,
};

const PAGE = 25;

/** `GET /policies`: visible policies, most recently issued first (an agent sees own ones). */
export function usePolicyList(filters: PolicyFilters) {
  return useInfiniteQuery({
    queryKey: policyKeys.list(filters),
    initialPageParam: 0,
    queryFn: ({ pageParam }) => api<Page<PolicySummary>>('/policies', { query: { ...filters, page: pageParam, size: PAGE } }),
    getNextPageParam: (last) => (last.page + 1 < last.totalPages ? last.page + 1 : undefined),
    placeholderData: keepPreviousData,
  });
}

/** `GET /policies/summary` for the policies KPI strip; waits while a custom range is incomplete. */
export function usePolicySummary(period: Period) {
  const query = periodQuery(period);
  return useQuery({
    queryKey: [...policyKeys.all, 'summary', query],
    queryFn: ({ signal }) => api<PolicyKpis>('/policies/summary', { query, signal }),
    enabled: !!query,
    placeholderData: keepPreviousData,
  });
}

/** `GET /policies/status-counts`: the counts on the status chips. */
export function usePolicyStatusCounts() {
  return useQuery({
    queryKey: [...policyKeys.all, 'status-counts'],
    queryFn: ({ signal }) => api<PolicyStatusCounts>('/policies/status-counts', { signal }),
    placeholderData: keepPreviousData,
  });
}

export function usePolicy(id: string | undefined) {
  return useQuery({ queryKey: policyKeys.detail(id ?? ''), queryFn: () => api<PolicyDetail>(`/policies/${id}`), enabled: !!id });
}

/**
 * `POST /policies`. One Idempotency-Key per opening of the sheet (renewed once the server has answered and the body
 * changed), so a retry after a lost response returns the policy booked the first time.
 */
export function useBookPolicy() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ body, key }: { body: BookPolicyInput; key: string }) =>
      api<PolicyDetail>('/policies', { method: 'POST', body, headers: { 'Idempotency-Key': key } }),
    onSuccess: (booked, { body }) => {
      qc.setQueryData(policyKeys.detail(booked.id), booked);
      void qc.invalidateQueries({ queryKey: ['payment-reminders'] });
      void qc.invalidateQueries({ queryKey: body.renewalItemId ? policyKeys.all : [...policyKeys.all, 'list'] });
      void qc.invalidateQueries({ queryKey: [...policyKeys.all, 'status-counts'] });
      if (body.renewalItemId) void qc.invalidateQueries({ queryKey: ['renewals'] });
      void qc.invalidateQueries({ queryKey: caseKeys.all });
    },
  });
}

/** `POST /policies/{id}/documents`: adds a document the caller uploaded; a stale version refetches the policy. */
export function useAddPolicyDocument(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (documentId: string) => {
      const version = qc.getQueryData<PolicyDetail>(policyKeys.detail(id))?.version;
      return api<PolicyDetail>(`/policies/${id}/documents`, { method: 'POST', body: { documentId, version } });
    },
    onSuccess: (next) => qc.setQueryData(policyKeys.detail(id), next),
    onError: () => qc.invalidateQueries({ queryKey: policyKeys.detail(id) }),
  });
}

/**
 * `POST /policies/{id}/corrections`: a data correction; the answer is the corrected policy. A refusal writes nothing,
 * so only a stale version refetches the policy.
 */
export function useCorrectPolicy(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CorrectPolicyInput) => api<PolicyDetail>(`/policies/${id}/corrections`, { method: 'POST', body }),
    onSuccess: (next) => {
      qc.setQueryData(policyKeys.detail(id), next);
      void qc.invalidateQueries({ queryKey: [...policyKeys.all, 'list'] });
      void qc.invalidateQueries({ queryKey: [...policyKeys.all, 'status-counts'] });
      void qc.invalidateQueries({ queryKey: caseKeys.all });
      // A premium correction moves the unpaid dues.
      void qc.invalidateQueries({ queryKey: ['payments', 'dues', id] });
    },
    onError: (e) => {
      if (isStale(e)) void qc.invalidateQueries({ queryKey: policyKeys.detail(id) });
    },
  });
}

export const reinstatementKey = (id: string) => ['policies', 'reinstatement', id] as const;

/** `GET /policies/{id}/reinstatement`: whether the cancelled policy can be reinstated and what that involves. */
export function useReinstatement(id: string | undefined, enabled = true) {
  return useQuery({ queryKey: reinstatementKey(id ?? ''), queryFn: () => api<Reinstatement>(`/policies/${id}/reinstatement`), enabled: !!id && enabled });
}

/** `POST /policies/{id}/reinstatement`, one Idempotency-Key per opening of the sheet. */
export function useReinstatePolicy(id: string) {
  const qc = useQueryClient();
  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: policyKeys.all }),
      qc.invalidateQueries({ queryKey: ['customers'] }),
      qc.invalidateQueries({ queryKey: ['payment-reminders'] }),
      qc.invalidateQueries({ queryKey: ['renewals'] }),
      qc.invalidateQueries({ queryKey: ['servicing'] }),
      qc.invalidateQueries({ queryKey: ['payments'] }),
      qc.invalidateQueries({ queryKey: caseKeys.all }),
    ]);
  return {
    refresh,
    ...useMutation({
      mutationFn: ({ body, key }: { body: ReinstatePolicyInput; key: string }) =>
        api<ReinstatementResult>(`/policies/${id}/reinstatement`, { method: 'POST', body, headers: { 'Idempotency-Key': key } }),
      onSuccess: refresh,
    }),
  };
}
