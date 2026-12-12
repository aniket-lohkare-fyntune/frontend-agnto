import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Page } from '../../lib/api';
import type { Lob, PartyType, Priority } from '../../lib/enums';
import { periodQuery, type Period } from '../../lib/period';
import type {
  Campaign,
  DispositionOption,
  DueFollowUp,
  LeadActivity,
  LeadDetail,
  LeadFilters,
  LeadListItem,
  LeadSummary,
  LeadSource,
  OpportunityInput,
  PartyDetail,
  PartyInput,
  PartyMatch,
  PartySummary,
  ReferralEvent,
} from './types';

const PAGE = 20;

/** What an outcome is being picked for: logging an activity or losing the lead. */
export type DispositionPurpose = 'LOG' | 'LOSE';

export const leadKeys = {
  all: ['leads'] as const,
  list: (f: LeadFilters) => ['leads', 'list', f] as const,
  detail: (id: string) => ['leads', id] as const,
  activities: (id: string) => ['leads', id, 'activities'] as const,
  referrals: (id: string) => ['leads', id, 'referrals'] as const,
  dispositionOptions: (id: string, purpose: DispositionPurpose) => ['leads', id, 'disposition-options', purpose] as const,
};

/* ---------- reads ---------- */

export function useLeadList(filters: LeadFilters) {
  return useInfiniteQuery({
    queryKey: leadKeys.list(filters),
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      api<Page<LeadListItem>>('/leads', { query: { ...filters, page: pageParam, size: PAGE, sort: 'createdAt,desc' } }),
    getNextPageParam: (last) => (last.page + 1 < last.totalPages ? last.page + 1 : undefined),
    placeholderData: keepPreviousData,
  });
}

/** `GET /leads/summary` for the leads KPI strip; waits while a custom range is incomplete. */
export function useLeadSummary(period: Period) {
  const query = periodQuery(period);
  return useQuery({
    queryKey: ['leads', 'summary', query],
    queryFn: ({ signal }) => api<LeadSummary>('/leads/summary', { query, signal }),
    enabled: !!query,
    placeholderData: keepPreviousData,
  });
}

export function useLead(id: string | undefined) {
  return useQuery({ queryKey: leadKeys.detail(id ?? ''), queryFn: () => api<LeadDetail>(`/leads/${id}`), enabled: !!id });
}

export function useActivities(id: string) {
  return useQuery({
    queryKey: leadKeys.activities(id),
    queryFn: () => api<Page<LeadActivity>>(`/leads/${id}/activities`, { query: { size: 100 } }).then((p) => p.content),
  });
}

export function useReferralHistory(id: string) {
  return useQuery({ queryKey: leadKeys.referrals(id), queryFn: () => api<ReferralEvent[]>(`/leads/${id}/referral-history`) });
}

/** Follow-ups due on or before `due`, oldest first. */
export function useDueFollowUps(due: string, enabled = true) {
  return useQuery({
    enabled,
    queryKey: ['follow-ups', due],
    queryFn: () => api<Page<DueFollowUp>>('/follow-ups', { query: { due, size: 100 } }).then((p) => p.content),
  });
}

export function useHotLeads(enabled = true) {
  return useQuery({
    enabled,
    queryKey: ['leads', 'hot'],
    queryFn: () =>
      api<Page<LeadListItem>>('/leads', { query: { priority: 'HIGH', size: 10, sort: 'priority,desc' } }).then((p) =>
        p.content.filter((l) => l.stage !== 'WON' && l.stage !== 'LOST'),
      ),
  });
}

export function searchParties(q: string, type?: PartyType) {
  return api<Page<PartySummary>>('/parties/search', { query: { q, size: 10, ...(type ? { type } : {}) } }).then((p) => p.content);
}

export function usePartySearch(q: string) {
  return useQuery({ queryKey: ['parties', 'search', q], queryFn: () => searchParties(q), enabled: q.trim().length >= 2 });
}

export function usePartyLeads(partyId: string | undefined) {
  return useQuery({
    queryKey: ['parties', partyId, 'leads'],
    queryFn: () => api<{ leads?: { id: string; lob: Lob; stage: string }[] }>(`/parties/${partyId}`).then((p) => p.leads ?? []),
    enabled: !!partyId,
  });
}

/** One party with its addresses and masked PAN (404 when the caller can't see it). */
export function useParty(partyId: string | undefined) {
  return useQuery({ queryKey: ['parties', partyId], queryFn: () => api<PartyDetail>(`/parties/${partyId}`), enabled: !!partyId });
}

/** The full PAN, for users who may edit the party; never cached. */
export function revealPan(partyId: string) {
  return api<{ pan: string }>(`/parties/${partyId}/pan`).then((r) => r.pan);
}

export type UpdatePartyInput = Omit<PartyInput, 'type'> & { version: number };

/** Replaces the party's details; refreshes it and the leads that show its name. */
export function useUpdateParty(partyId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdatePartyInput) => api<PartyDetail>(`/parties/${partyId}`, { method: 'PATCH', body }),
    onSuccess: (party) => {
      qc.setQueryData(['parties', partyId], party);
      void qc.invalidateQueries({ queryKey: ['customers'] });
      qc.invalidateQueries({ queryKey: ['entities'] });
      qc.invalidateQueries({ queryKey: ['platform', 'tenants'] });
      qc.invalidateQueries({ queryKey: leadKeys.all });
    },
    onError: () => qc.invalidateQueries({ queryKey: ['parties', partyId] }),
  });
}

export function findPartyMatches(mobile: string) {
  return api<PartyMatch[]>('/parties/matches', { query: { mobile } });
}

export function assigneeOptions(leadId: string, q: string) {
  return api<Page<{ id: string; fullName: string }>>(`/leads/${leadId}/assignee-options`, { query: { q, size: 20 } }).then((p) =>
    p.content.map((u) => ({ value: u.id, label: u.fullName })),
  );
}

/** Outcomes to offer on this lead; refreshed with the lead, since what they do depends on its stage. */
export function useDispositionOptions(leadId: string, purpose: DispositionPurpose) {
  return useQuery({
    queryKey: leadKeys.dispositionOptions(leadId, purpose),
    queryFn: () => api<DispositionOption[]>(`/leads/${leadId}/disposition-options`, { query: { purpose } }),
  });
}

/* ---------- master data (rarely changes, cache long) ---------- */

const MASTER = { staleTime: 10 * 60_000 };

export const useLeadSources = () =>
  useQuery({ queryKey: ['config', 'sources'], queryFn: () => api<LeadSource[]>('/lead-config/lead-sources', { query: { status: 'ACTIVE' } }), ...MASTER });
export const useCampaigns = () =>
  useQuery({ queryKey: ['config', 'campaigns'], queryFn: () => api<Campaign[]>('/lead-config/campaigns', { query: { status: 'ACTIVE' } }), ...MASTER });

/* ---------- writes ---------- */

/** Every lead write returns the fresh lead; store it and refresh lists and activity. */
function useLeadWrite<V>(leadId: string, call: (v: V) => Promise<LeadDetail>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: call,
    onSuccess: (lead) => {
      qc.setQueryData(leadKeys.detail(leadId), lead);
      qc.invalidateQueries({ queryKey: leadKeys.all });
      qc.invalidateQueries({ queryKey: ['follow-ups'] });
    },
    onError: () => qc.invalidateQueries({ queryKey: leadKeys.detail(leadId) }),
  });
}

export interface LogActivityInput {
  type: string;
  occurredAt: string;
  notes?: string;
  outcome?: string;
  subDispositionId?: string;
  followUpAt?: string;
  version: number;
}

export const useLogActivity = (leadId: string) =>
  useLeadWrite(leadId, (body: LogActivityInput) =>
    api<{ lead: LeadDetail }>(`/leads/${leadId}/activities`, { method: 'POST', body }).then((r) => r.lead),
  );

export const useAssignLead = (leadId: string) =>
  useLeadWrite(leadId, (body: { assigneeUserId: string; reason?: string; version: number }) =>
    api<LeadDetail>(`/leads/${leadId}/assign`, { method: 'POST', body }),
  );

export const useLoseLead = (leadId: string) =>
  useLeadWrite(leadId, (body: { outcome: string; subDispositionId?: string; notes?: string; version: number }) =>
    api<LeadDetail>(`/leads/${leadId}/lose`, { method: 'POST', body }),
  );

export const useReopenLead = (leadId: string) =>
  useLeadWrite(leadId, (body: { reason: string; version: number }) => api<LeadDetail>(`/leads/${leadId}/reopen`, { method: 'POST', body }));

export const useSetPriority = (leadId: string) =>
  useLeadWrite(leadId, (body: { priority: Priority; version: number }) =>
    api<LeadDetail>(`/leads/${leadId}/priority`, { method: 'POST', body }),
  );

export const useUpdateOpportunity = (leadId: string) =>
  useLeadWrite(leadId, (body: Partial<OpportunityInput> & { version: number }) =>
    api<LeadDetail>(`/leads/${leadId}`, { method: 'PATCH', body }),
  );

export const useRescheduleFollowUp = (leadId: string) =>
  useLeadWrite(leadId, ({ followUpId, ...body }: { followUpId: string; newDueAt: string; reason: string; version: number }) =>
    api<LeadDetail>(`/follow-ups/${followUpId}/reschedule`, { method: 'POST', body }),
  );

export interface CaptureInput {
  partyId?: string;
  party?: PartyInput;
  opportunities: OpportunityInput[];
  referredByPartyId?: string;
}

export function useCaptureEnquiry(idempotencyKey: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CaptureInput) =>
      api<{ captureId: string; partyId: string; leads: { id: string }[] }>('/leads/captures', {
        method: 'POST',
        body,
        headers: { 'Idempotency-Key': idempotencyKey },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: leadKeys.all }),
  });
}
