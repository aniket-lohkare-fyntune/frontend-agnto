import type { BusinessType, CaseStage, Lob } from '../../lib/enums';

export type RenewalComponent = 'POLICY' | 'OWN_DAMAGE' | 'THIRD_PARTY';
export type RenewalWorkState = 'OPEN' | 'IN_PROGRESS' | 'WAITING_CUSTOMER' | 'WAITING_INSURER' | 'CLOSED';
export type RenewalOutcome = 'RENEWED_WITH_US' | 'RENEWED_ELSEWHERE' | 'CUSTOMER_DECLINED' | 'INSURER_DECLINED' | 'EXPIRED_UNRESOLVED' | 'NOT_APPLICABLE';
export type RenewalBucket = 'OVERDUE' | 'DUE_7' | 'DUE_30' | 'FOLLOW_UP_DUE';
export type RenewalPolicyStatus = 'RENEWAL_DUE' | 'GRACE' | 'EXPIRED';
/** Outcome groups of closed renewals: lost is every outcome the summary counts as lost. */
export type RenewalResult = 'RENEWED' | 'LOST' | 'NOT_APPLICABLE';

export const RENEWAL_POLICY_STATUS: Record<RenewalPolicyStatus, string> = {
  RENEWAL_DUE: 'Renewal due',
  GRACE: 'Grace',
  EXPIRED: 'Expired',
};

export const COMPONENT: Record<RenewalComponent, string> = { POLICY: 'Policy', OWN_DAMAGE: 'Own damage', THIRD_PARTY: 'Third party' };
export const WORK_STATE: Record<RenewalWorkState, string> = {
  OPEN: 'Not started',
  IN_PROGRESS: 'In progress',
  WAITING_CUSTOMER: 'Waiting for customer',
  WAITING_INSURER: 'Waiting for insurer',
  CLOSED: 'Closed',
};
export const OUTCOME: Record<RenewalOutcome, string> = {
  RENEWED_WITH_US: 'Renewed with us',
  RENEWED_ELSEWHERE: 'Renewed elsewhere',
  CUSTOMER_DECLINED: 'Customer declined',
  INSURER_DECLINED: 'Insurer declined',
  EXPIRED_UNRESOLVED: 'Expired, unresolved',
  NOT_APPLICABLE: 'Not applicable',
};
/** Lost outcomes need a reason. */
export const LOST: RenewalOutcome[] = ['RENEWED_ELSEWHERE', 'CUSTOMER_DECLINED', 'INSURER_DECLINED'];

export interface RenewalEvent {
  kind: 'CREATED' | 'UPDATED' | 'ASSIGNED' | 'PROPOSAL_STARTED' | 'EXPIRY_CHANGED' | 'CLOSED' | 'REOPENED';
  workState: RenewalWorkState;
  outcome?: RenewalOutcome;
  note?: string;
  details?: Record<string, unknown>;
  actorUserId?: string;
  actorName?: string;
  occurredAt: string;
}

/** A renewal item; the queue leaves out the detail-only fields. */
export interface RenewalItem {
  id: string;
  policyId: string;
  policyNumber: string;
  lob: Lob;
  insurerId: string;
  insurerName: string;
  productName: string;
  customerPartyId: string;
  customerName: string;
  customerMobile?: string;
  component: RenewalComponent;
  expiresOn: string;
  /** Last day to renew with continuity after expiry (non-motor); absent without grace. */
  graceEndsOn?: string;
  assigneeUserId?: string;
  assigneeName?: string;
  workState: RenewalWorkState;
  nextAction?: string;
  followUpOn?: string;
  outcome?: RenewalOutcome;
  lostReasonCode?: string;
  lostReasonLabel?: string;
  outcomeNote?: string;
  elsewhereInsurerId?: string;
  successorPolicyId?: string;
  successorPolicyNumber?: string;
  successorLeadId?: string;
  /** The renewal policy cancelled from its start that reopened this item. */
  cancelledSuccessor?: { policyId: string; policyNumber?: string; reasonCode?: string; reasonLabel?: string; effectiveOn?: string };
  warnings?: string[];
  closedAt?: string;
  /** Who closed it; absent when the system did (the daily job, a cancellation or a correction). */
  closedByName?: string;
  version: number;
  coverEndsOn?: string;
  ownDamageEndsOn?: string;
  thirdPartyEndsOn?: string;
  renewalWindowDays?: number;
  events?: RenewalEvent[];
  proposals?: { caseId: string; caseReference: string; stage: CaseStage; insurerName?: string; createdAt: string }[];
  otherOpenItems?: { id: string; policyId: string; policyNumber: string; component: RenewalComponent; expiresOn: string }[];
}

export interface RenewalSummary {
  overdueCount: number;
  dueIn7Count: number;
  dueIn30Count: number;
  followUpDueCount: number;
  unassignedCount: number;
  missingExpiryCount: number;
  /** Items closed in the requested period, those renewed with us, those lost, and renewed of renewed + lost. */
  closed: number;
  renewedWithUs: number;
  lost: number;
  retentionPercent?: number | null;
}

export interface RenewalFilters {
  bucket?: RenewalBucket;
  state?: RenewalWorkState;
  assignee?: string;
  lob?: Lob;
  insurerId?: string;
  policyStatus?: RenewalPolicyStatus;
  expiresFrom?: string;
  expiresTo?: string;
  /** Closed view: the outcome group and the closing days (inclusive, IST). Any of them implies state CLOSED. */
  result?: RenewalResult;
  closedFrom?: string;
  closedTo?: string;
  q?: string;
  page?: number;
}

/** What a renewal starts from (GET /renewal-items/{id}/prefill). */
export interface RenewalPrefill {
  renewalItemId: string;
  lob: Lob;
  proposerPartyId: string;
  proposerName?: string;
  /** PERSON or ORGANISATION (a group health renewal is booked for its organisation). */
  proposerType?: import('../../lib/enums').PartyType;
  /** The proposer's primary contacts, so a booking keeps them. */
  proposerMobile?: string;
  proposerEmail?: string;
  insurerId?: string;
  productId?: string;
  /** No catalogue product is carried: the expiring policy's printed name and UIN (same insurer), kept as text. */
  productName?: string;
  productUin?: string;
  variantId?: string;
  /** The suggested plan (a bundled policy's own damage renews as SAOD, …); staff may choose another. */
  planTypeCode?: string;
  /** Own damage only: our policy holding the active third-party cover the renewal links to. */
  activeTpRecordId?: string;
  businessType: BusinessType;
  /** Last day the expiring policy can still be renewed with continuity (non-motor). */
  graceEndsOn?: string;
  graceState?: 'NOT_EXPIRED' | 'IN_GRACE' | 'GRACE_OVER';
  sections: Record<string, { values?: Record<string, unknown>; items?: { partyId?: string; values?: Record<string, unknown> }[] }>;
  skipped: string[];
  /** E.g. a gap in cover after a cancelled renewal. */
  warnings?: string[];
}

/** "Renewal P002 cancelled (cheque bounced)": the note on an item reopened by a cancelled renewal. */
export function cancelledSuccessorNote(item: Pick<RenewalItem, 'cancelledSuccessor'>): string | undefined {
  const c = item.cancelledSuccessor;
  if (!c) return undefined;
  const reason = c.reasonLabel?.toLowerCase() ?? c.reasonCode?.replace(/_/g, ' ').toLowerCase();
  return `Renewal${c.policyNumber ? ` ${c.policyNumber}` : ''} cancelled${reason ? ` (${reason})` : ''}`;
}
