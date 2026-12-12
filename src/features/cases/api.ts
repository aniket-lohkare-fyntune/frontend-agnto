import { keepPreviousData, type QueryClient, useInfiniteQuery, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { api, ApiProblem, authHeaders, refreshSession, type Page } from '../../lib/api';
import { LOB_INFO, type CaseStage, type Lob } from '../../lib/enums';
import type { BusinessEntity } from '../entities/api';
import { leadKeys } from '../leads/api';
import { useInsurers } from '../platform/api';
import type { FormAction, SectionValues } from '../forms/types';
import { useToast } from '../../ui/Toast';
import { periodQuery, type Period } from '../../lib/period';
import { stagesOf } from './outcome';
import type { CaseAttention, CaseDetail, CaseInStageSort, CaseQueueFilters, CaseSummary, CaseSummaryKpis, ChangeProductInput, OfferedProduct, SectionSaveResult, StartCaseInput } from './types';

export { useFormDefinition } from '../forms/api';

export const caseKeys = {
  all: ['cases'] as const,
  detail: (id: string) => ['cases', 'detail', id] as const,
  lead: (leadId: string) => ['cases', 'lead', leadId] as const,
  mine: (stage?: CaseStage) => ['cases', 'mine', stage ?? 'ALL'] as const,
  queue: (f: CaseQueueFilters, inStageSort?: CaseInStageSort) => ['cases', 'queue', f, inStageSort] as const,
  queueCount: (f: CaseQueueFilters) => ['cases', 'queue-count', f] as const,
  attention: ['cases', 'attention'] as const,
};

/** A random key for `Idempotency-Key`; `crypto.randomUUID` needs a secure context, phones on a LAN address are not one. */
export function newIdempotencyKey(): string {
  if (typeof crypto.randomUUID === 'function' && window.isSecureContext) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/* ---------- reads ---------- */

/**
 * One case. The page that edits it passes `editing`: the form is the source of truth there, so the case is not
 * refetched behind the agent's back (window focus, reconnect); conflicts are handled by the autosave instead.
 */
export function useCase(id: string | undefined, editing = false) {
  return useQuery({
    queryKey: caseKeys.detail(id ?? ''),
    queryFn: () => api<CaseDetail>(`/cases/${id}`),
    enabled: !!id,
    ...(editing ? { refetchOnMount: 'always' as const, refetchOnWindowFocus: false, refetchOnReconnect: false, staleTime: Infinity } : {}),
  });
}

export const fetchCase = (id: string) => api<CaseDetail>(`/cases/${id}`);

/** The lead's cases, newest first. */
export function useLeadCases(leadId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: caseKeys.lead(leadId ?? ''),
    queryFn: () => api<CaseSummary[]>(`/leads/${leadId}/cases`),
    enabled: !!leadId && enabled,
  });
}

/** The caller's own cases in a stage (drafts by default), newest first. */
export function useMyCases(stage: CaseStage = 'PROPOSAL_IN_PROGRESS', enabled = true) {
  return useQuery({
    queryKey: caseKeys.mine(stage),
    queryFn: () => api<Page<CaseSummary>>('/cases', { query: { mine: true, stage, size: 20 } }).then((p) => p.content),
    enabled,
  });
}

/** Full details of several cases (e.g. drafts, to say how much is left); each shares the case's cache entry. */
export function useCaseDetails(ids: string[]) {
  return useQueries({ queries: ids.map((id) => ({ queryKey: caseKeys.detail(id), queryFn: () => fetchCase(id), staleTime: 60_000 })) });
}

/** Products the tenant can sell for a LOB (ACTIVE with a current UIN), optionally of one insurer. */
export function useOfferedProducts(lob: Lob | undefined, insurerId?: string, booking = false) {
  const query = useQuery({
    queryKey: ['insurance-products', lob, booking ? 'booking' : 'sale'],
    queryFn: () => api<OfferedProduct[]>(booking ? '/insurance-products/booking' : '/insurance-products', { query: { lob } }),
    enabled: !!lob,
    // A booking copies a policy already issued, often of a product an admin is adding meanwhile: always re-read it.
    staleTime: booking ? 0 : 5 * 60_000,
  });
  const products = useMemo(() => (query.data ?? []).filter((p) => !insurerId || p.insurerId === insurerId), [query.data, insurerId]);
  return { ...query, products };
}

/** ACTIVE business entities, for "selling through" (needs entity:read). */
export function useSellingEntities(enabled: boolean) {
  return useQuery({
    queryKey: ['entities', 'selling'],
    queryFn: () => api<Page<BusinessEntity>>('/entities', { query: { status: 'ACTIVE', size: 100 } }).then((p) => p.content),
    enabled,
    staleTime: 5 * 60_000,
  });
}

/** The entity's ACTIVE appointment with an insurer, if it has one. */
export const appointmentWith = (entity: BusinessEntity, insurerId: string) =>
  entity.appointments?.find((a) => a.insuranceCompanyId === insurerId && a.status === 'ACTIVE');

/**
 * Insurers that may sell a LOB (their category is one the LOB allows), with the ones the tenant holds an active
 * appointment with (through any active entity) flagged so they can be listed first.
 */
export function useLobInsurers(lob: Lob | undefined, entities: BusinessEntity[] | undefined) {
  const insurers = useInsurers('ACTIVE');
  const data = useMemo(() => {
    if (!lob || !insurers.data) return undefined;
    const categories = LOB_INFO[lob]?.insurerCategories ?? [];
    const appointed = new Set<string>();
    for (const e of entities ?? []) {
      for (const a of e.appointments ?? []) if (a.status === 'ACTIVE') appointed.add(a.insuranceCompanyId);
      for (const id of e.insurerIds ?? []) appointed.add(id);
    }
    return insurers.data
      .filter((i) => i.status === 'ACTIVE' && categories.includes(i.category))
      .map((i) => ({ ...i, appointed: appointed.has(i.id) }));
  }, [lob, insurers.data, entities]);
  return { ...insurers, data };
}

/** A small fixed option list (`/options/{source}`): case reasons, requirement kinds. */
export function useCaseOptions(source: string, enabled = true) {
  return useQuery({
    queryKey: ['options', source],
    queryFn: () => api<{ items: { value: string; label: string }[] }>(`/options/${source}`).then((r) => r.items),
    enabled,
    staleTime: 10 * 60_000,
  });
}

/** Withdrawal reasons (`/options/WITHDRAW_REASON`). OTHER needs a note. */
export const useWithdrawReasons = (enabled: boolean) => useCaseOptions('WITHDRAW_REASON', enabled);

const QUEUE_PAGE = 30;

/** The query string of `GET /cases/queue` for the URL filters. */
function queueQuery(f: CaseQueueFilters) {
  return {
    stage: stagesOf(f.view),
    pendingWith: f.pendingWith,
    insurerId: f.insurerId,
    lob: f.lob,
    ownerId: f.ownerId,
    ops: f.ops,
    minDaysInStage: f.minDays,
    q: f.q,
  };
}

/** The scoped work queue (S6.1), newest first by default. */
export function useCaseQueue(filters: CaseQueueFilters, inStageSort?: CaseInStageSort) {
  return useInfiniteQuery({
    queryKey: caseKeys.queue(filters, inStageSort),
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => api<Page<CaseSummary>>('/cases/queue', {
      signal,
      query: {
        ...queueQuery(filters),
        sort: inStageSort ? `daysInStage,${inStageSort}` : undefined,
        page: pageParam,
        size: QUEUE_PAGE,
      },
    }),
    getNextPageParam: (last) => (last.page + 1 < last.totalPages ? last.page + 1 : undefined),
    placeholderData: keepPreviousData,
  });
}

/** How many cases each tab holds under the other filters (one-row pages, so only the totals travel). */
export function useQueueCounts(filters: CaseQueueFilters[]) {
  return useQueries({
    queries: filters.map((f) => ({
      queryKey: caseKeys.queueCount(f),
      queryFn: ({ signal }: { signal: AbortSignal }) => api<Page<CaseSummary>>('/cases/queue', { signal, query: { ...queueQuery(f), size: 1 } }).then((p) => p.totalElements),
      staleTime: 30_000,
    })),
  });
}

/** `GET /cases/summary` for the proposals KPI strip; waits while a custom range is incomplete. */
export function useCaseSummary(period: Period) {
  const query = periodQuery(period);
  return useQuery({
    queryKey: ['cases', 'summary', query],
    queryFn: ({ signal }) => api<CaseSummaryKpis>('/cases/summary', { query, signal }),
    enabled: !!query,
    placeholderData: keepPreviousData,
  });
}

/** Today's cards: requirements due, proposals returned, drafts (the caller's own cases). */
export function useCaseAttention(enabled: boolean) {
  return useQuery({ queryKey: caseKeys.attention, queryFn: () => api<CaseAttention>('/cases/attention'), enabled });
}

/** Dry-run of the server's checks on whole-form values: resolves when they pass, throws ApiProblem 422 otherwise. */
export function validateForm(lob: string, action: FormAction, body: { context: Record<string, unknown>; sections: Record<string, SectionValues> }) {
  return api<void>(`/forms/${lob}/validate`, { method: 'POST', query: { action }, body });
}

/**
 * Opens a stored document in a new tab. The file needs the bearer token, so it is fetched and shown as an object
 * URL; the tab is opened first, inside the click, so pop-up blockers allow it.
 */
export async function openDocument(documentId: string, page?:number) {
  const tab = window.open('', '_blank');
  const get = () => fetch(`/api/v1/documents/${documentId}/content`, { headers: authHeaders(), credentials: 'include' });
  try {
    let res = await get();
    if (res.status === 401 && (await refreshSession())) res = await get();
    if (!res.ok) throw new ApiProblem(res.status);
    const url = URL.createObjectURL(await res.blob());
    const target=page?`${url}#page=${Math.max(1,Math.floor(page))}`:url;
    if (tab) tab.location.href = target;
    else window.open(target, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (e) {
    tab?.close();
    throw e;
  }
}

/* ---------- writes ---------- */

/** A started or closed case moves its lead (stage, timeline): refresh the lead, its cases and the agent's drafts. */
function useRefreshLead() {
  const qc = useQueryClient();
  return (leadId?: string) => {
    qc.invalidateQueries({ queryKey: caseKeys.all });
    if (leadId) {
      qc.invalidateQueries({ queryKey: leadKeys.detail(leadId) });
      qc.invalidateQueries({ queryKey: leadKeys.activities(leadId) });
    }
    qc.invalidateQueries({ queryKey: [...leadKeys.all, 'list'] });
  };
}

/**
 * `POST /leads/{id}/cases`. The caller keeps one Idempotency-Key per sheet and passes it with each attempt, so a
 * retry after a lost response returns the case created the first time instead of a second one.
 */
export function useStartCase(leadId: string) {
  const qc = useQueryClient();
  const refresh = useRefreshLead();
  return useMutation({
    mutationFn: ({ body, key }: { body: StartCaseInput; key: string }) =>
      api<CaseDetail>(`/leads/${leadId}/cases`, { method: 'POST', body, headers: { 'Idempotency-Key': key } }),
    onSuccess: (created) => {
      qc.setQueryData(caseKeys.detail(created.id), created);
      refresh(leadId);
    },
  });
}

export function saveSection(caseId: string, code: string, payload: SectionValues, version: number) {
  return api<SectionSaveResult>(`/cases/${caseId}/sections/${code}`, { method: 'PATCH', body: { ...payload, version } });
}

/** Saves one section and keeps the cached case (version, that section) in step with the server. */
export function useSaveSection(caseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ code, payload, version }: { code: string; payload: SectionValues; version: number }) => saveSection(caseId, code, payload, version),
    onSuccess: (saved) => {
      qc.setQueryData<CaseDetail>(caseKeys.detail(caseId), (old) =>
        old ? { ...old, version: saved.version, sections: { ...old.sections, [saved.section]: { values: saved.values, items: saved.items } } } : old,
      );
    },
  });
}

/**
 * A case action answered with the fresh case: cache it, and refresh everything else under `cases` (queue, tab
 * counts, Today, the lead's cases) and the lead, without refetching the case just received.
 */
function applyCase(qc: QueryClient, caseId: string, next: CaseDetail) {
  qc.setQueryData(caseKeys.detail(caseId), next);
  void qc.invalidateQueries({ queryKey: caseKeys.all, predicate: (q) => !(q.queryKey[1] === 'detail' && q.queryKey[2] === caseId) });
  if (next.stage === 'ISSUED') {
    void qc.invalidateQueries({ queryKey: ['policies'] });
    void qc.invalidateQueries({ queryKey: ['renewals'] });
  }
  if (next.leadId) {
    void qc.invalidateQueries({ queryKey: leadKeys.detail(next.leadId) });
    void qc.invalidateQueries({ queryKey: leadKeys.activities(next.leadId) });
  }
  void qc.invalidateQueries({ queryKey: [...leadKeys.all, 'list'] });
}

function useCaseTransition<V>(caseId: string, call: (v: V) => Promise<CaseDetail>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: call,
    onSuccess: (next) => applyCase(qc, caseId, next),
  });
}

/**
 * `PATCH /cases/{id}/product`: a draft's insurer, product, variant and plan type, or (operations, while the insurer
 * has it) the variant and plan type. Any 409 (stale version, or the case moved on) refetches the case.
 */
export function useChangeProduct(caseId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: ChangeProductInput & { version: number }) => api<CaseDetail>(`/cases/${caseId}/product`, { method: 'PATCH', body }),
    onSuccess: (next) => applyCase(qc, caseId, next),
    onError: (e) => {
      if (e instanceof ApiProblem && e.status === 409) void qc.invalidateQueries({ queryKey: caseKeys.detail(caseId) });
    },
  });
}

export const useSubmitCase = (caseId: string) =>
  useCaseTransition(caseId, (version: number) => api<CaseDetail>(`/cases/${caseId}/submit`, { method: 'POST', body: { version } }));

export const useWithdrawCase = (caseId: string) =>
  useCaseTransition(caseId, (body: { reasonCode: string; note?: string; version: number }) =>
    api<CaseDetail>(`/cases/${caseId}/withdraw`, { method: 'POST', body }),
  );

/** `POST /leads/{id}/cases/withdraw-open`: withdraws the lead's other open proposals (all but `exceptCaseId`). */
export function useWithdrawOpen(leadId: string) {
  const refresh = useRefreshLead();
  return useMutation({
    mutationFn: (body: { exceptCaseId?: string; reasonCode: string; note?: string }) =>
      api<{ withdrawn: number }>(`/leads/${leadId}/cases/withdraw-open`, { method: 'POST', body }),
    onSuccess: () => refresh(leadId),
  });
}

export function useDeleteDraft(caseId: string) {
  const qc = useQueryClient();
  const refresh = useRefreshLead();
  return useMutation({
    mutationFn: ({ version }: { version: number; leadId?: string }) => api<void>(`/cases/${caseId}`, { method: 'DELETE', query: { version } }),
    onSuccess: (_, { leadId }) => {
      qc.removeQueries({ queryKey: caseKeys.detail(caseId) });
      refresh(leadId);
    },
  });
}

/** The stale-version conflict every case action can hit. */
export const isStale = (e: unknown) => e instanceof ApiProblem && e.code === 'CONCURRENT_MODIFICATION';

export interface CaseCommand {
  /** Path under `/cases/{id}/`, e.g. `take-over`, `requirements/{rid}/close`. */
  path: string;
  method?: 'POST' | 'PATCH';
  body?: Record<string, unknown>;
}

/**
 * Runs one insurer-outcome action (take over, return, NSTP, requirements, issue, reject, withdraw). The case's latest
 * cached `version` is sent with it; the answer replaces the cached case and refreshes the queue, the lead, its
 * cases and Today. A stale version (409) or any other 409 (the stage moved on) refetches the case; a stale version
 * also says so in a toast, so callers only need to show their own errors.
 */
export function useCaseCommand(caseId: string) {
  const qc = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: ({ path, method = 'POST', body = {} }: CaseCommand) => {
      const version = qc.getQueryData<CaseDetail>(caseKeys.detail(caseId))?.version;
      return api<CaseDetail>(`/cases/${caseId}/${path}`, { method, body: { ...body, version } });
    },
    onSuccess: (next) => applyCase(qc, caseId, next),
    onError: (e) => {
      if (!(e instanceof ApiProblem) || e.status !== 409) return;
      // A possible duplicate is answered in the form (reason, then resend); the case itself did not change.
      if (e.code === 'POSSIBLE_DUPLICATE_POLICY') return;
      void qc.invalidateQueries({ queryKey: caseKeys.detail(caseId) });
      void qc.invalidateQueries({ queryKey: [...caseKeys.all, 'queue'] });
      if (isStale(e)) toast('This proposal changed — refreshed', 'error');
    },
  });
}

/**
 * An object URL for a stored document (it needs the bearer token, so it can't be linked directly), for inline
 * previews; revoked when the id changes or the viewer closes.
 */
export function useDocumentUrl(documentId: string | undefined) {
  const [state, setState] = useState<{ url?: string; type?: string; error?: unknown; loading: boolean }>({ loading: false });
  useEffect(() => {
    if (!documentId) {
      setState({ loading: false });
      return;
    }
    let live = true;
    let url: string | undefined;
    setState({ loading: true });
    (async () => {
      const get = () => fetch(`/api/v1/documents/${documentId}/content`, { headers: authHeaders(), credentials: 'include' });
      let res = await get();
      if (res.status === 401 && (await refreshSession())) res = await get();
      if (!res.ok) throw new ApiProblem(res.status);
      const blob = await res.blob();
      url = URL.createObjectURL(blob);
      if (live) setState({ url, type: blob.type, loading: false });
      else URL.revokeObjectURL(url);
    })().catch((error) => live && setState({ error, loading: false }));
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [documentId]);
  return state;
}
