import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useRef } from 'react';
import { api, ApiProblem } from '../../lib/api';
import type { Lob } from '../../lib/enums';
import { isStale } from '../cases/api';
import { policyKeys } from '../policies/api';
import { conflictOf, decideRequest, idempotencyFor, listQuery, type Conflict } from './model';
import type {
  AssigneeOption, CardChange, DecisionBody, EndorsementFilters, EndorsementFormView, EndorsementPage, EndorsementReason, EndorsementRow,
  EndorsementSummary, EndorsementView, FollowUps, ProfileDone, SiblingDrafts,
} from './types';
import type { PolicyVersion } from '../policies/types';

export { isStale };

export const endorsementKeys = {
  all: ['endorsements'] as const,
  list: (f: EndorsementFilters) => ['endorsements', 'list', f] as const,
  summary: ['endorsements', 'summary'] as const,
  one: (id: string) => ['endorsements', 'one', id] as const,
  forPolicy: (policyId: string) => ['endorsements', 'policy', policyId] as const,
  form: (policyId: string, endorsementId?: string) => ['endorsements', 'form', policyId, endorsementId ?? 'new'] as const,
  reasons: (lob: string) => ['endorsements', 'reasons', lob] as const,
  followUps: (id: string) => ['endorsements', 'follow-ups', id] as const,
  version: (policyId: string, which: string, before: boolean) => ['endorsements', 'version', policyId, which, before] as const,
};

const PAGE = 25;

/** `GET /endorsements`, keyset paged: each page's `next` is the cursor of the following one. */
export function useEndorsementList(filters: EndorsementFilters, enabled = true) {
  return useInfiniteQuery({
    queryKey: endorsementKeys.list(filters),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => api<EndorsementPage>('/endorsements', { query: { ...listQuery(filters), after: pageParam, size: PAGE }, signal }),
    getNextPageParam: (last) => last.next ?? undefined,
    placeholderData: keepPreviousData,
    enabled,
  });
}

/** `GET /endorsements/summary`: the tab counters, for the list's status chip (undefined = All). */
export const useEndorsementSummary = (status?: string, enabled = true) =>
  useQuery({
    queryKey: [...endorsementKeys.summary, status ?? 'ANY'],
    queryFn: ({ signal }) => api<EndorsementSummary>('/endorsements/summary', { query: { status: status ?? 'ANY' }, signal }),
    enabled,
    placeholderData: keepPreviousData,
  });

export const useEndorsement = (id?: string) =>
  useQuery({ queryKey: endorsementKeys.one(id ?? ''), queryFn: ({ signal }) => api<EndorsementView>(`/endorsements/${id}`, { signal }), enabled: !!id });

/** `GET /policies/{id}/endorsements`, newest first. */
export const usePolicyEndorsements = (policyId?: string, enabled = true) =>
  useQuery({ queryKey: endorsementKeys.forPolicy(policyId ?? ''), queryFn: () => api<EndorsementRow[]>(`/policies/${policyId}/endorsements`), enabled: !!policyId && enabled });

/** `GET /policies/{id}/endorsement-form`: the LOB's form, what each section may add or remove, and the locks of other open endorsements. */
export const useEndorsementForm = (policyId?: string, endorsementId?: string) =>
  useQuery({
    queryKey: endorsementKeys.form(policyId ?? '', endorsementId),
    queryFn: () => api<EndorsementFormView>(`/policies/${policyId}/endorsement-form`, { query: { endorsementId } }),
    enabled: !!policyId,
  });

/** `GET /endorsement-reasons?lob=`: the reasons, "Other" last. */
export const useEndorsementReasons = (lob?: Lob) =>
  useQuery({ queryKey: endorsementKeys.reasons(lob ?? ''), queryFn: () => api<EndorsementReason[]>('/endorsement-reasons', { query: { lob } }), enabled: !!lob, staleTime: 5 * 60_000 });

export const assigneeOptions = (id: string, q: string) => api<AssigneeOption[]>(`/endorsements/${id}/assignee-options`, { query: { q } });

/** Refreshes the endorsement queries: the queue, its counters, the policy's list of endorsements and the form's locks. */
function refreshEndorsements(qc: QueryClient, policyId?: string) {
  void qc.invalidateQueries({ queryKey: ['endorsements', 'list'] });
  void qc.invalidateQueries({ queryKey: endorsementKeys.summary });
  void qc.invalidateQueries({ queryKey: policyId ? endorsementKeys.forPolicy(policyId) : ['endorsements', 'policy'] });
}

/** What a raise, decision, withdrawal, refund or raise-again changes beyond endorsements: the policy, the policy list and its dues. */
function refreshPolicy(qc: QueryClient, policyId?: string) {
  refreshEndorsements(qc, policyId);
  if (policyId) {
    void qc.invalidateQueries({ queryKey: policyKeys.detail(policyId) });
    void qc.invalidateQueries({ queryKey: ['payments', 'dues', policyId] });
  }
  void qc.invalidateQueries({ queryKey: [...policyKeys.all, 'list'] });
  void qc.invalidateQueries({ queryKey: [...policyKeys.all, 'status-counts'] });
}

/**
 * The versions of endorsements this browser wrote itself, recorded before the answer reaches the cache: the open form can tell its
 * own writes from someone else's changes (a change it did not write reloads the cards).
 */
export const ownWrites = new Map<string, number>();

/**
 * A stale version answered with the fresh endorsement: it replaces the cached view (and so every screen that reads it),
 * and what depends on it is refetched. A 409 without the body is answered by fetching the endorsement and waiting for it.
 */
export async function applyConflict(qc: QueryClient, id: string, e: unknown): Promise<Conflict | undefined> {
  let conflict = e instanceof ApiProblem ? conflictOf(e) : undefined;
  if (!conflict) return undefined;
  if (!conflict.endorsement) {
    try {
      const fresh = await qc.fetchQuery({ queryKey: endorsementKeys.one(id), queryFn: () => api<EndorsementView>(`/endorsements/${id}`), staleTime: 0 });
      conflict = { ...conflict, endorsement: fresh, currentVersion: fresh.version };
    } catch {
      void qc.invalidateQueries({ queryKey: endorsementKeys.one(id) });
    }
  } else qc.setQueryData(endorsementKeys.one(id), conflict.endorsement);
  refreshEndorsements(qc, conflict.endorsement?.policy.id);
  void qc.invalidateQueries({ queryKey: ['endorsements', 'form'] });
  if (conflict.currentPolicyVersion != null && conflict.endorsement) void qc.invalidateQueries({ queryKey: policyKeys.detail(conflict.endorsement.policy.id) });
  return conflict;
}

/** `POST /policies/{id}/endorsements`: the Details card raises a DRAFT. */
export function useRaiseEndorsement(policyId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CardChange) => api<EndorsementView>(`/policies/${policyId}/endorsements`, { method: 'POST', body }),
    onSuccess: (view) => {
      qc.setQueryData(endorsementKeys.one(view.id), view);
      refreshPolicy(qc, policyId);
    },
  });
}

/**
 * Stores an answer and refreshes. `policy` is whether the policy, its list and its dues change too (a decision, withdrawal or
 * refund; not a card save, a send or an assignment). A stale version stores the fresh endorsement from the 409; a lock
 * conflict refetches the form's locks.
 */
type Scope = boolean | 'detail';
function useWrite<V>(id: string, call: (v: V) => Promise<EndorsementView>, scope: Scope | ((v: V) => Scope) = false) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: call,
    onSuccess: (view, v) => {
      const policy = typeof scope === 'function' ? scope(v) : scope;
      ownWrites.set(id, view.version);
      qc.setQueryData(endorsementKeys.one(id), view);
      if (policy === true) refreshPolicy(qc, view.policy.id);
      else {
        refreshEndorsements(qc, view.policy.id);
        // Send and assign change what the policy sheet's open endorsements show; not the policy list or dues.
        if (policy === 'detail') void qc.invalidateQueries({ queryKey: policyKeys.detail(view.policy.id) });
      }
    },
    onError: async (e) => {
      if (await applyConflict(qc, id, e)) return;
      if (e instanceof ApiProblem && e.code === 'FIELD_LOCKED_BY_ENDORSEMENT') void qc.invalidateQueries({ queryKey: ['endorsements', 'form'] });
    },
  });
}

/** `PATCH /endorsements/{id}`: one card. */
export const useSaveCard = (id: string) =>
  // The Details card changes the reasons the policy sheet lists beside its open endorsements.
  useWrite(id, (body: CardChange) => api<EndorsementView>(`/endorsements/${id}`, { method: 'PATCH', body }), (b) => (b.card === 'DETAILS' ? 'detail' : false));

export const useSendEndorsement = (id: string) =>
  useWrite(id, (body: { version: number; withInsurerOn?: string }) => api<EndorsementView>(`/endorsements/${id}/send`, { method: 'POST', body }), 'detail');

export const useWithdrawEndorsement = (id: string) =>
  useWrite(id, (body: { version: number; note?: string }) => api<EndorsementView>(`/endorsements/${id}/withdraw`, { method: 'POST', body }), true);

export const useAssignEndorsement = (id: string) =>
  useWrite(id, (body: { version: number; assigneeUserId?: string }) => api<EndorsementView>(`/endorsements/${id}/assign`, { method: 'POST', body }), 'detail');

export const useReceiveRefund = (id: string) =>
  useWrite(id, (body: { version: number; status: 'RECEIVED'; receivedOn: string; amount?: number; reference?: string }) =>
    api<EndorsementView>(`/endorsements/${id}/refund`, { method: 'PATCH', body }), true);

/**
 * `POST /endorsements/{id}/decide`. The key is kept per distinct body, so pressing the button again after a lost answer repeats it
 * and the server returns the first result; a changed body gets a new key.
 */
export function useDecide(id: string) {
  const sent = useRef<{ key: string; body: string } | undefined>(undefined);
  return useWrite(id, (body: DecisionBody) => {
    sent.current = idempotencyFor(sent.current, body, () => crypto.randomUUID());
    const { path, init } = decideRequest(id, body, sent.current.key);
    return api<EndorsementView>(path, init);
  }, true);
}

/** `POST /endorsements/{id}/raise-again`: a new DRAFT from a rejected one. */
export function useRaiseAgain(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<EndorsementView>(`/endorsements/${id}/raise-again`, { method: 'POST' }),
    onSuccess: (view) => {
      qc.setQueryData(endorsementKeys.one(view.id), view);
      refreshPolicy(qc, view.policy.id);
    },
  });
}

/** `GET /policies/{id}/versions/original|{endorsementId}[?before=true]`: the policy at one point of its endorsement history. */
export const usePolicyVersion = (policyId: string, which: 'original' | string, before = false) =>
  useQuery({
    queryKey: endorsementKeys.version(policyId, which, before),
    queryFn: ({ signal }) => api<PolicyVersion>(`/policies/${policyId}/versions/${which}`, { query: { before: before || undefined }, signal }),
    staleTime: 60_000,
  });

/** `GET /endorsements/{id}/follow-ups`: what is still open after an approval; `enabled` only for an approved endorsement. */
export const useFollowUps = (endorsementId?: string, enabled = true) =>
  useQuery({ queryKey: endorsementKeys.followUps(endorsementId ?? ''), queryFn: ({ signal }) => api<FollowUps>(`/endorsements/${endorsementId}/follow-ups`, { signal }), enabled: !!endorsementId && enabled });

/**
 * One follow-up write: the answer carries what is pending now, which replaces the cached list; the policy and the queue are
 * refreshed because applying to the profile or drafting on other policies changes them.
 */
function useFollowUpWrite<R extends { pending: FollowUps }, B>(endorsementId: string, path: 'profile' | 'sibling-drafts') {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: B) => api<R>(`/endorsements/${endorsementId}/follow-ups/${path}`, { method: 'POST', body }),
    onSuccess: (done) => {
      qc.setQueryData(endorsementKeys.followUps(endorsementId), done.pending);
      refreshEndorsements(qc);
      void qc.invalidateQueries({ queryKey: [...policyKeys.all, 'list'] });
      void qc.invalidateQueries({ queryKey: [...policyKeys.all, 'status-counts'] });
      void qc.invalidateQueries({ queryKey: [...policyKeys.all, 'detail'] });
      // Applying to the profile changes the customer's record (and what Customer 360 and the party views show).
      if (path === 'profile') for (const key of [['customers'], ['parties']]) void qc.invalidateQueries({ queryKey: key });
    },
    onError: () => void qc.invalidateQueries({ queryKey: endorsementKeys.followUps(endorsementId) }),
  });
}

export const useApplyProfileFollowUp = (endorsementId: string) => useFollowUpWrite<ProfileDone, { lineIds: string[] }>(endorsementId, 'profile');
export const useSiblingDrafts = (endorsementId: string) => useFollowUpWrite<SiblingDrafts, { policyIds: string[] }>(endorsementId, 'sibling-drafts');

/** `POST .../follow-ups/dismiss`: the chosen lines or policies are not offered again. */
export function useDismissFollowUps(endorsementId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { lineIds?: string[]; policyIds?: string[] }) => api<FollowUps>(`/endorsements/${endorsementId}/follow-ups/dismiss`, { method: 'POST', body }),
    onSuccess: (pending) => qc.setQueryData(endorsementKeys.followUps(endorsementId), pending),
    onError: () => void qc.invalidateQueries({ queryKey: endorsementKeys.followUps(endorsementId) }),
  });
}
