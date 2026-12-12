import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Page } from '../../lib/api';
import { periodQuery, type Period } from '../../lib/period';
import type { RenewalFilters, RenewalItem, RenewalOutcome, RenewalPrefill, RenewalSummary, RenewalWorkState } from './types';
import type { CaseDetail } from '../cases/types';
import { policyKeys } from '../policies/api';

export const renewalKeys = {
  all: ['renewals'] as const,
  list: (filters: RenewalFilters) => ['renewals', 'list', filters] as const,
  summary: ['renewals', 'summary'] as const,
  one: (id: string) => ['renewals', 'one', id] as const,
};

export const useRenewalItems = (filters: RenewalFilters) =>
  useQuery({
    queryKey: renewalKeys.list(filters),
    queryFn: ({ signal }) => api<Page<RenewalItem>>('/renewal-items', { query: { ...filters, size: 25 }, signal }),
  });

/**
 * `GET /renewal-items/summary`. Without a `period` the server's default (this month) applies, which is what the
 * dashboard wants; with one the closure figures follow it, and the request waits while a custom range is incomplete.
 */
export function useRenewalSummary(enabled = true, period?: Period) {
  const query = period ? periodQuery(period) : undefined;
  return useQuery({
    queryKey: query ? [...renewalKeys.summary, query] : renewalKeys.summary,
    queryFn: ({ signal }) => api<RenewalSummary>('/renewal-items/summary', { query, signal }),
    enabled: enabled && (!period || !!query),
    placeholderData: keepPreviousData,
  });
}

export const useRenewalItem = (id?: string) =>
  useQuery({ queryKey: renewalKeys.one(id ?? ''), queryFn: () => api<RenewalItem>(`/renewal-items/${id}`), enabled: !!id });

export function renewalAssignees(id: string, q: string) {
  return api<{ id: string; fullName: string }[]>(`/renewal-items/${id}/assignee-options`, { query: { q } });
}

/** Every item write returns the item: store it and refresh the queue. */
function useItemWrite<V>(id: string, call: (v: V) => Promise<RenewalItem>, affectsPolicy = false) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: call,
    onSuccess: (saved) => {
      qc.setQueryData(renewalKeys.one(id), saved);
      if (affectsPolicy) void qc.invalidateQueries({ queryKey: policyKeys.all });
      return qc.invalidateQueries({ queryKey: ['renewals', 'list'] }).then(() => qc.invalidateQueries({ queryKey: renewalKeys.summary }));
    },
  });
}

export const usePlanRenewal = (id: string) =>
  useItemWrite(id, (body: { version: number; workState: RenewalWorkState; nextAction?: string; followUpOn?: string; note?: string }) =>
    api<RenewalItem>(`/renewal-items/${id}`, { method: 'PATCH', body }),
  );
export const useAssignRenewal = (id: string) =>
  useItemWrite(id, (body: { version: number; assigneeUserId?: string; note?: string }) => api<RenewalItem>(`/renewal-items/${id}/assign`, { method: 'POST', body }));
export const useCloseRenewal = (id: string) =>
  useItemWrite(
    id,
    (body: { version: number; outcome: RenewalOutcome; lostReasonCode?: string; note?: string; elsewhereInsurerId?: string; successorPolicyId?: string }) =>
      api<RenewalItem>(`/renewal-items/${id}/close`, { method: 'POST', body }),
    true,
  );
export const useReopenRenewal = (id: string) =>
  useItemWrite(id, (body: { version: number; note?: string }) => api<RenewalItem>(`/renewal-items/${id}/reopen`, { method: 'POST', body }), true);

/** Opens the policy's next renewal item now (or returns its open one). */
export function useOpenRenewal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (policyId: string) => api<RenewalItem[]>(`/policies/${policyId}/renewal-items`, { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: renewalKeys.all }),
  });
}

export const fetchRenewalPrefill = (id: string, insurerId?: string) =>
  api<RenewalPrefill>(`/renewal-items/${id}/prefill`, { query: insurerId ? { insurerId } : {} });

/** Starts a renewal proposal on the item's renewal lead (with the carried values saved). */
export function useStartRenewalProposal(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ key, ...body }: { key: string; insurerId: string; productId?: string; variantId?: string; planTypeCode?: string }) =>
      api<CaseDetail>(`/renewal-items/${id}/proposals`, { method: 'POST', body, headers: { 'Idempotency-Key': key } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: renewalKeys.all }),
  });
}
