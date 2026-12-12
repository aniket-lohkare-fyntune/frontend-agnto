import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { api, type Page } from '../../lib/api';
import { PERMS, useAuth } from '../../lib/auth';
import { LOB_INFO, type Lob } from '../../lib/enums';
import type { FormDefinition } from '../forms/types';
import { isStale } from '../cases/api';
import { listQuery } from './labels';
import type {
  Claim, ClaimAssignee, ClaimBenefit, ClaimDocumentType, ClaimDuplicate, ClaimEvent, ClaimEventKind, ClaimFilters, ClaimIntakeBody, ClaimLinkKind,
  ClaimListView, ClaimRow, ClaimSummary, DocumentSensitivity,
} from './types';
import type { buildInsurerUpdateBody } from './insurerModel';

export { isStale };

export const claimKeys = {
  all: ['claims'] as const,
  list: (f: ClaimFilters, view: ClaimListView) => ['claims', 'list', f, view] as const,
  summary: (view: ClaimListView) => ['claims', 'summary', view] as const,
  one: (id: string) => ['claims', 'one', id] as const,
  events: (id: string, kind?: ClaimEventKind) => ['claims', 'events', id, kind ?? 'ALL'] as const,
  duplicates: (id: string) => ['claims', 'duplicates', id] as const,
  forPolicy: (policyId: string, page: number) => ['claims', 'policy', policyId, page] as const,
  forCustomer: (partyId: string, page: number) => ['claims', 'customer', partyId, page] as const,
};

/* ---- who may do what ---- */

/** Claims can be recorded and handled for this LOB (the platform's rollout switch). */
export const claimsEnabledFor = (lob?: Lob) => !!lob && !!LOB_INFO[lob]?.claimsEnabled;
export const anyClaimsLob = () => Object.values(LOB_INFO).some((l) => l.claimsEnabled);

export function useClaimAccess() {
  const { can } = useAuth();
  return {
    read: can(PERMS.claimRead) || can(PERMS.claimReport),
    report: can(PERMS.claimReport),
    handle: can(PERMS.claimHandle),
    /** May assign anyone (claim:assign); a handler without it may only take a claim for themselves. */
    assign: can(PERMS.claimAssign),
    manage: can(PERMS.claimManage),
  };
}

/* ---- queue ---- */

export const useClaims = (filters: ClaimFilters, view: ClaimListView, enabled = true) =>
  useQuery({
    queryKey: claimKeys.list(filters, view),
    queryFn: ({ signal }) => api<Page<ClaimRow>>('/claims', { query: listQuery(filters, view), signal }),
    placeholderData: keepPreviousData,
    enabled,
  });

export const useClaimSummary = (view: ClaimListView, enabled = true) =>
  useQuery({
    queryKey: claimKeys.summary(view),
    queryFn: ({ signal }) => api<ClaimSummary>('/claims/summary', { query: { view }, signal }),
    placeholderData: keepPreviousData,
    enabled,
  });

/** The claims on a policy (the policy sheet's Claims tab), newest first. */
export const usePolicyClaims = (policyId: string, page: number, enabled = true) =>
  useQuery({
    queryKey: claimKeys.forPolicy(policyId, page),
    queryFn: ({ signal }) => api<Page<ClaimRow>>(`/policies/${policyId}/claims`, { query: { page, size: 25 }, signal }),
    enabled,
    placeholderData: keepPreviousData,
  });

/** A customer's claims across their policies (Customer 360's Claims tab): no drafts. */
export const useCustomerClaims = (partyId: string, page: number, enabled = true) =>
  useQuery({
    queryKey: claimKeys.forCustomer(partyId, page),
    queryFn: ({ signal }) => api<Page<ClaimRow>>('/claims', { query: { view: 'ALL', customerPartyId: partyId, page, size: 25 }, signal }),
    enabled,
    placeholderData: keepPreviousData,
  });

/** Up to 50 active claim handlers by name: assignees and the handler filter. */
export const fetchAssignees = (q: string) => api<ClaimAssignee[]>('/claims/assignees', { query: { q } });

/* ---- one claim ---- */

export const useClaim = (id?: string) =>
  useQuery({ queryKey: claimKeys.one(id ?? ''), queryFn: ({ signal }) => api<Claim>(`/claims/${id}`, { signal }), enabled: !!id });

export const useClaimDuplicates = (id: string, enabled: boolean) =>
  useQuery({ queryKey: claimKeys.duplicates(id), queryFn: () => api<ClaimDuplicate[]>(`/claims/${id}/duplicates`), enabled });

/** The timeline, newest first, 50 per page. */
export const useClaimEvents = (id: string, kind?: ClaimEventKind) =>
  useInfiniteQuery({
    queryKey: claimKeys.events(id, kind),
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => api<Page<ClaimEvent>>(`/claims/${id}/events`, { query: { kind, page: pageParam, size: 50 }, signal }),
    getNextPageParam: (last) => (last.page + 1 < last.totalPages ? last.page + 1 : undefined),
  });

/** After any write: the claim itself, then everything that lists or counts claims. */
export function storeClaim(qc: QueryClient, claim: Claim, policyId?: string) {
  qc.setQueryData(claimKeys.one(claim.id), claim);
  for (const key of ['list', 'summary', 'events', 'duplicates', 'policy', 'customer']) void qc.invalidateQueries({ queryKey: ['claims', key] });
  if (policyId) void qc.invalidateQueries({ queryKey: ['claims', 'policy', policyId] });
}

/** A stale version: the claim (with its documents and queries) is reloaded, so the sheet can retry on fresh rows. */
function refetchClaim(qc: QueryClient, id: string) {
  void qc.invalidateQueries({ queryKey: claimKeys.one(id) });
}

/** A command on a completed claim; it answers with the claim, which replaces the cached one. A stale version refetches it. */
function useClaimCommand<V extends object>(id: string, path: string, method: 'POST' | 'PATCH' | 'DELETE' = 'POST') {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: V) =>
      method === 'DELETE' ? api<Claim>(`/claims/${id}${path}`, { method, query: body as Record<string, number> }) : api<Claim>(`/claims/${id}${path}`, { method, body }),
    onSuccess: (claim) => storeClaim(qc, claim),
    onError: (e) => {
      if (isStale(e)) refetchClaim(qc, id);
    },
  });
}

export const useAssignClaim = (id: string) => useClaimCommand<{ version: number; assigneeUserId?: string }>(id, '/assign');
export const useSetNextAction = (id: string) =>
  useClaimCommand<{ version: number; nextAction?: string; dueAt?: string }>(id, '/next-action');
export const useLogContact = (id: string) => useClaimCommand<{ channel: string; audience: string; note: string }>(id, '/contacts');
export type InsurerUpdateBody = ReturnType<typeof buildInsurerUpdateBody>;
export const useRecordInsurerUpdate = (id: string) => useClaimCommand<InsurerUpdateBody>(id, '/insurer-update');
export const useLinkClaim = (id: string) => useClaimCommand<{ version: number; linkedClaimId: string; kind: ClaimLinkKind; reason: string }>(id, '/links');
export const useDismissDuplicate = (id: string, otherId: string) => useClaimCommand<{ version: number; reason: string }>(id, `/duplicates/${otherId}/dismiss`);
export const useUnlinkClaim = (id: string, linkId: string) => useClaimCommand<{ version: number; reason: string }>(id, `/links/${linkId}/unlink`);

/* ---- intake ---- */

export const createClaimDraft = (body: ClaimIntakeBody, key: string) =>
  api<Claim>('/claims', { method: 'POST', body, headers: { 'Idempotency-Key': key } });
export const replaceClaimIntake = (id: string, body: ClaimIntakeBody & { version: number }) => api<Claim>(`/claims/${id}/intake`, { method: 'PUT', body });
export const completeClaim = (id: string, version: number) => api<Claim>(`/claims/${id}/complete`, { method: 'POST', body: { version } });
export const linkClaimPolicy = (id: string, version: number, policyId: string) =>
  api<Claim>(`/claims/${id}/link-policy`, { method: 'POST', body: { version, policyId } });
export const deleteClaimDraft = (id: string, version: number) => api<void>(`/claims/${id}`, { method: 'DELETE', query: { version } });
export const fetchClaimDuplicates = (id: string) => api<ClaimDuplicate[]>(`/claims/${id}/duplicates`);
export const postClaimLink = (id: string, body: { version: number; linkedClaimId: string; kind: ClaimLinkKind; reason: string }) =>
  api<Claim>(`/claims/${id}/links`, { method: 'POST', body });
export const postClaimDismiss = (id: string, otherId: string, body: { version: number; reason: string }) =>
  api<Claim>(`/claims/${id}/duplicates/${otherId}/dismiss`, { method: 'POST', body });

/* ---- catalogue ---- */

/** What the LOB can claim; with the policy's plan type and coverage codes, which benefits it offers. */
/**
 * The LOB's benefits for a policy's plan type and coverage. {@code coverageKnown}: the policy's covers are known, so an
 * empty {@code coverage} (a claimed location with no covers of its own) is "cover not recorded", as on the saved claim.
 * The previous list stays shown while another item's list loads (no flash of the picker).
 */
export const useClaimBenefits = (lob: Lob | undefined, planType?: string, coverage?: string[], coverageKnown?: boolean) =>
  useQuery({
    queryKey: ['claim-benefits', lob, planType ?? '', [...(coverage ?? [])].sort(), coverageKnown ?? null],
    queryFn: ({ signal }) => api<ClaimBenefit[]>('/claim-benefits', { query: { lob, planType, coverage, coverageKnown }, signal }),
    enabled: !!lob && claimsEnabledFor(lob),
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
  });

/** A benefit's claim form (the registry shape): DETAILS are the intake facts, OUTCOME what the insurer reports on an update. */
export const useClaimForm = (benefit: string | undefined, lob: Lob | undefined, section: 'DETAILS' | 'OUTCOME' = 'DETAILS') =>
  useQuery({
    queryKey: ['claim-form', benefit, lob, section],
    queryFn: ({ signal }) => api<FormDefinition>(`/claim-forms/${benefit}`, { query: { lob, section }, signal }),
    enabled: !!benefit && !!lob,
    staleTime: Infinity,
    retry: false,
  });

/* ---- documents and queries of a claim (listed on the claim itself) ---- */

/** Every claim document type of the claim's benefit; the ones its LOB group suggests come first (`suggested`). */
export const useClaimDocumentTypes = (claim: Pick<Claim, 'benefitCode' | 'lob'>) =>
  useQuery({
    queryKey: ['claim-document-types', claim.benefitCode, claim.lob],
    queryFn: () => api<ClaimDocumentType[]>(`/claim-benefits/${claim.benefitCode}/document-types`, { query: { lob: claim.lob } }),
    enabled: !!claim.benefitCode && !!claim.lob,
    staleTime: 10 * 60_000,
  });

export interface AttachBody { version: number; documentId: string; sensitivity?: DocumentSensitivity; note?: string; reason?: string }
export interface DocumentUpdateBody { version: number; sensitivity: DocumentSensitivity; reason?: string }
export interface SupersedeBody { version: number; documentId: string; note?: string; sensitivity?: DocumentSensitivity; reason?: string }
export interface RaiseQueryBody { version: number; raisedOn: string; insurerRef?: string; documentsAsked?: string[]; askedText?: string; note?: string; expectedBy?: string }
export interface ResolveQueryBody { version: number; resolvedOn: string; documentIds?: string[]; note: string }

export const useAttachDocument = (id: string) => useClaimCommand<AttachBody>(id, '/documents');
export const useUpdateDocument = (id: string, claimDocumentId: string) => useClaimCommand<DocumentUpdateBody>(id, `/documents/${claimDocumentId}`, 'PATCH');
export const useSupersedeDocument = (id: string, claimDocumentId: string) => useClaimCommand<SupersedeBody>(id, `/documents/${claimDocumentId}/supersede`);
export const useRaiseQuery = (id: string) => useClaimCommand<RaiseQueryBody>(id, '/queries');
export const useResolveQuery = (id: string, queryId: string) => useClaimCommand<ResolveQueryBody>(id, `/queries/${queryId}/resolve`);
