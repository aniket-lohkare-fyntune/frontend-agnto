import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import type { Brokerage, BrokerageInput } from './types';

export const brokerageKey = (policyId: string) => ['policies', 'brokerage', policyId] as const;

/** `GET /policies/{id}/brokerage`; only asked for by users who may see it. */
export const useBrokerage = (policyId: string, enabled: boolean) =>
  useQuery({ queryKey: brokerageKey(policyId), queryFn: () => api<Brokerage>(`/policies/${policyId}/brokerage`), enabled });

/** `PUT /policies/{id}/brokerage`: the whole brokerage; a stale version answers 409 (refetched by the caller). */
export function useSaveBrokerage(policyId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: BrokerageInput) => api<Brokerage>(`/policies/${policyId}/brokerage`, { method: 'PUT', body }),
    onSuccess: (saved) => qc.setQueryData(brokerageKey(policyId), saved),
    onError: () => qc.invalidateQueries({ queryKey: brokerageKey(policyId) }),
  });
}
