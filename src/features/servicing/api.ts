import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Page } from '../../lib/api';
import { periodQuery, type Period } from '../../lib/period';
import type { RefundBasis, RefundStatus, ServicingCaptureInput, ServicingKpis, ServicingRequest } from './types';

export const servicingKeys = {
  all: ['servicing'] as const,
  policy: (policyId: string) => ['servicing', 'policy', policyId] as const,
  list: (status?: string, q?: string, page?: number) => ['servicing', 'list', status, q, page] as const,
};

export const usePolicyServicing = (policyId: string, enabled = true) =>
  useQuery({ queryKey: servicingKeys.policy(policyId), queryFn: () => api<ServicingRequest[]>(`/policies/${policyId}/servicing-requests`), enabled });

export const useServicingQueue = (status?: string, q?: string, page = 0) =>
  useQuery({
    queryKey: servicingKeys.list(status, q, page),
    queryFn: ({ signal }) => api<Page<ServicingRequest>>('/servicing-requests', { query: { status, q, page, size: 25 }, signal }),
  });

/** `GET /servicing-requests/summary` for the cancellations KPI strip; waits while a custom range is incomplete. */
export function useServicingSummary(period: Period) {
  const query = periodQuery(period);
  return useQuery({
    queryKey: [...servicingKeys.all, 'summary', query],
    queryFn: ({ signal }) => api<ServicingKpis>('/servicing-requests/summary', { query, signal }),
    enabled: !!query,
    placeholderData: keepPreviousData,
  });
}

export const fetchRefundEstimate = (policyId: string, effectiveOn: string) =>
  api<{ estimatedAmount?: number }>(`/policies/${policyId}/refund-estimate`, { query: { effectiveOn } });

/** Every servicing write changes the policy too (stage, timeline, dues): refresh both. */
function useServicingWrite<V>(_policyId: string, call: (v: V) => Promise<ServicingRequest>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: call,
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: servicingKeys.all }),
        qc.invalidateQueries({ queryKey: ['policies'] }),
        qc.invalidateQueries({ queryKey: ['payment-reminders'] }),
        qc.invalidateQueries({ queryKey: ['renewals'] }),
      ]),
  });
}

export const useCaptureServicing = (policyId: string) =>
  useServicingWrite(policyId, ({ key, ...body }: ServicingCaptureInput & { key: string }) =>
    api<ServicingRequest>(`/policies/${policyId}/servicing-requests`, { method: 'POST', body, headers: { 'Idempotency-Key': key } }),
  );
export const useSubmitServicing = (policyId: string) =>
  useServicingWrite(policyId, ({ id, ...body }: { id: string; version: number; insurerReference?: string }) =>
    api<ServicingRequest>(`/servicing-requests/${id}/submit`, { method: 'POST', body }),
  );
export const useDecideServicing = (policyId: string) =>
  useServicingWrite(
    policyId,
    ({ id, ...body }: { id: string; version: number; decision: 'ACCEPTED' | 'REJECTED'; effectiveOn?: string; note?: string; insurerReference?: string; refundBasis?: RefundBasis; confirmedAmount?: string }) =>
      api<ServicingRequest>(`/servicing-requests/${id}/decision`, { method: 'POST', body }),
  );
export const useWithdrawServicing = (policyId: string) =>
  useServicingWrite(policyId, ({ id, ...body }: { id: string; version: number; note?: string }) =>
    api<ServicingRequest>(`/servicing-requests/${id}/withdraw`, { method: 'POST', body }),
  );
export const useUpdateRefund = (policyId: string) =>
  useServicingWrite(
    policyId,
    ({ id, ...body }: { id: string; version: number; status: RefundStatus; basis: RefundBasis; estimatedAmount?: string; confirmedAmount?: string; confirmedOn?: string; paidAmount?: string; paidOn?: string; paymentReference?: string; note?: string }) =>
      api<ServicingRequest>(`/servicing-requests/${id}/refund`, { method: 'PATCH', body }),
  );

export const useLifeStatus = (policyId: string, enabled: boolean) =>
  useQuery({ queryKey: ['servicing', 'life', policyId], queryFn: () => api<import('./types').LifeStatus>(`/policies/${policyId}/life-status`), enabled });

export function useRecordLifeStatus(policyId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { expectedCurrent: string; status: string; effectiveOn: string; insurerReference?: string; documentId?: string; note?: string; revivalInterestAmount?: string; healthDeclarationDocumentId?: string }) =>
      api<import('./types').LifeStatus>(`/policies/${policyId}/life-status`, { method: 'POST', body }),
    onSuccess: (saved) => {
      qc.setQueryData(['servicing', 'life', policyId], saved);
      return qc.invalidateQueries({ queryKey: ['payment-reminders'] });
    },
  });
}
