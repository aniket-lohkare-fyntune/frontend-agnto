import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Page } from '../../lib/api';
import type { Lob, PartyType } from '../../lib/enums';
import type { PartyDetail, PartySummary } from '../leads/types';
import { periodQuery, type Period } from '../../lib/period';
import type { PolicyListStatus, PolicySummary } from '../policies/types';

export const RELATIONS: Record<string, string> = { PARENT: 'Parent', CHILD: 'Child', SPOUSE: 'Spouse', SIBLING: 'Sibling', SPOC: 'Contact person', SPOC_FOR: 'Contact for', DIRECTOR: 'Director', DIRECTOR_OF: 'Director of', EMPLOYEE: 'Employee', EMPLOYER: 'Employer', SUBSIDIARY: 'Subsidiary', HOLDING_COMPANY: 'Holding company' };
export interface PolicyRow {
  policy: PolicySummary;
  roles: string[];
  nextPremiumDueOn?: string | null;
  nextPremiumDueAmount?: number | null;
  lastPremiumPaidOn?: string | null;
  allPremiumDuesSettled?: boolean;
  overdueCount?: number;
  overdueSince?: string | null;
}
export interface Overview { customer: PartyDetail; policyCount: number | null; renewalCount: number | null; upcomingRenewals: PolicySummary[] }
export interface FamilyNode { customer: PartySummary; canOpen: boolean }
export interface FamilyEdge { id: string; fromPartyId: string; toPartyId: string; type: string }
export interface FamilyBranch { nodes: FamilyNode[]; edges: FamilyEdge[]; page: number; totalElements: number; hasMore: boolean }
export interface Suggestion { insuredItemId: string; caseId: string; reference: string; phase: string; proposerPartyId: string; proposerName: string; memberPartyId: string; memberName: string; relationCode: string; relationLabel: string; relation?: string; sourceVersion: number; previouslyEnded: boolean }
export interface Candidate { id: string; partyA: PartySummary; partyB: PartySummary; status: string; matchedOn: string[]; version: number }
export interface MergePreview { primary: PartyDetail; other: PartyDetail; version: string; fields: { key: string; primaryValue: unknown; otherValue: unknown; conflict: boolean; locked: boolean }[]; contacts: { id: string; partyId: string; type: string; value: string; primary: boolean }[]; addresses: PartyDetail['addresses']; blockers: string[]; affectedRecords: Record<string, number>; endingRelationships: string[] }
export interface MergeCommand { primaryId: string; otherId: string; version: string; sources: Record<string, string>; primaryMobileId?: string; primaryEmailId?: string; primaryAddressId?: string; reason: string }

export function useCustomers(q: string, type: PartyType | undefined, page: number) {
  return useQuery({ queryKey: ['customers', 'directory', q, type, page], queryFn: ({ signal }) => api<Page<PartySummary>>('/customers', { query: { q, type, page, size: 25 }, signal }) });
}
/** `GET /customers/summary`: the customers KPI strip, over the same customers as the directory. */
export interface CustomerKpis {
  /** Customers in the directory. */
  total: number;
  /** Absent without policy:read. Customers who hold at least one in-force policy (as policyholder). */
  withInForcePolicy?: number | null;
  /** Customers holding exactly one in-force policy. */
  singlePolicy?: number | null;
  /** Customers added in the period. */
  created: number;
}
/** The summary for the strip; waits while a custom range is incomplete. */
export function useCustomerSummary(period: Period) {
  const query = periodQuery(period);
  return useQuery({
    queryKey: ['customers', 'summary', query],
    queryFn: ({ signal }) => api<CustomerKpis>('/customers/summary', { query, signal }),
    enabled: !!query,
    placeholderData: keepPreviousData,
  });
}
export function useOverview(id: string) {
  return useQuery({ queryKey: ['customers', id, 'overview'], queryFn: () => api<Overview>(`/customers/${id}/overview`) });
}
export interface CustomerPolicyFilters {
  lob?: Lob;
  fy?: number;
  status?: PolicyListStatus;
}

export function useCustomerPolicies(id: string, otherRoles: boolean, page: number, enabled = true, filters?: CustomerPolicyFilters) {
  const query = { otherRoles, page, size: 25, ...filters };
  return useQuery({ queryKey: ['customers', id, 'policies', query], queryFn: ({ signal }) => api<Page<PolicyRow>>(`/customers/${id}/policies`, { query, signal }), enabled });
}
export function useFamily(id: string, page = 0) {
  return useQuery({ queryKey: ['customers', id, 'family', page], queryFn: () => api<FamilyBranch>(`/customers/${id}/family`, { query: { page } }) });
}
export function useSuggestions(id: string, page: number) {
  return useQuery({ queryKey: ['customers', id, 'suggestions', page], queryFn: () => api<Page<Suggestion>>(`/customers/${id}/relationship-suggestions`, { query: { page, size: 25 } }) });
}
export function useCustomerMutation<T>(mutate: (body: T) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: mutate, onSuccess: async () => {
    await Promise.all([['customers'], ['parties'], ['leads'], ['policies'], ['cases'], ['payment-reminders']].map(queryKey => qc.invalidateQueries({ queryKey })));
  } });
}

export function relationFrom(edge: FamilyEdge, anchor: string): string {
  const from = edge.fromPartyId === anchor;
  return ({ PARENT_OF: from ? 'CHILD' : 'PARENT', SPOUSE: 'SPOUSE', SIBLING: 'SIBLING', SPOC: from ? 'SPOC_FOR' : 'SPOC', DIRECTOR: from ? 'DIRECTOR_OF' : 'DIRECTOR', EMPLOYEE_OF: from ? 'EMPLOYER' : 'EMPLOYEE', SUBSIDIARY_OF: from ? 'HOLDING_COMPANY' : 'SUBSIDIARY' } as Record<string, string>)[edge.type] ?? edge.type;
}
