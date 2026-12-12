import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../../lib/api';
import type { Lob } from '../../../lib/enums';
import type { EndorsementRules, OtherUsage, PlatformReason } from './model';

export const reasonKeys = {
  all: ['platform', 'endorsement-reasons'] as const,
  list: (lob?: Lob, active?: boolean) => ['platform', 'endorsement-reasons', 'list', lob, active] as const,
  other: ['platform', 'endorsement-reasons', 'other-usage'] as const,
  rules: (lob: Lob) => ['platform', 'endorsement-rules', lob] as const,
};

/** `GET /platform/endorsement-reasons`: one LOB's reasons in order, filtered by active state. */
export const useReasons = (lob?: Lob, active?: boolean) =>
  useQuery({ queryKey: reasonKeys.list(lob, active), queryFn: ({ signal }) => api<PlatformReason[]>('/platform/endorsement-reasons', { query: { lob, active }, signal }), enabled: !!lob });

export const useOtherUsage = () => useQuery({ queryKey: reasonKeys.other, queryFn: ({ signal }) => api<OtherUsage[]>('/platform/endorsement-reasons/other-usage', { signal }) });

/** `GET /platform/endorsement-rules?lob=`: read-only. */
export const useEndorsementRules = (lob?: Lob) =>
  useQuery({ queryKey: reasonKeys.rules(lob ?? ('' as Lob)), queryFn: ({ signal }) => api<EndorsementRules>('/platform/endorsement-rules', { query: { lob }, signal }), enabled: !!lob, staleTime: 5 * 60_000 });

/** The rules of several LOBs (the sections a multi-LOB create can offer). */
export const useRulesOf = (lobs: Lob[]) =>
  useQueries({ queries: lobs.map((lob) => ({ queryKey: reasonKeys.rules(lob), queryFn: ({ signal }: { signal: AbortSignal }) => api<EndorsementRules>('/platform/endorsement-rules', { query: { lob }, signal }), staleTime: 5 * 60_000 })) });

function useRefresh() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: reasonKeys.all });
    // The tenants' endorsement form reads the reasons of a LOB.
    void qc.invalidateQueries({ queryKey: ['endorsements', 'reasons'] });
  };
}

/** `POST /platform/endorsement-reasons`: one reason per LOB ticked, all or none. */
export function useCreateReasons() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: (body: unknown) => api<PlatformReason[]>('/platform/endorsement-reasons', { method: 'POST', body }), onSuccess: refresh });
}

/** `PATCH /platform/endorsement-reasons/{id}`. */
export function useUpdateReason(id: string) {
  const refresh = useRefresh();
  return useMutation({ mutationFn: (body: unknown) => api<PlatformReason>(`/platform/endorsement-reasons/${id}`, { method: 'PATCH', body }), onSuccess: refresh, onError: refresh });
}
