import type { ActivityType, AddressKind, Gender, Lob, PartyType, Priority, PurchaseTimeline, Stage } from '../../lib/enums';
import type { Address, AddressInput } from '../../lib/geo';

export interface PartySummary {
  id: string;
  type: PartyType;
  displayName: string;
  mobile?: string;
  email?: string;
  possibleDuplicate?: boolean;
}

export interface LeadTerms {
  purchaseTimeline?: PurchaseTimeline;
  /** The date the timeline points to, fixed when the timeline was given (absent for EXPLORING). */
  expectedPurchaseBy?: string;
}

export interface FollowUp {
  id: string;
  leadId: string;
  dueAt: string;
  assigneeUserId?: string;
  status: 'OPEN' | 'DONE' | 'RESCHEDULED';
}

/** Policy terms arrive flattened onto the lead (server uses @JsonUnwrapped). */
export interface LeadListItem extends LeadTerms {
  id: string;
  party: PartySummary;
  referredBy?: PartySummary;
  lob: Lob;
  stage: Stage;
  assigneeUserId?: string;
  assigneeName?: string;
  nextFollowUpAt?: string;
  priority: Priority;
  version: number;
  createdByName?: string;
  createdAt?: string;
}

export interface LeadDetail extends LeadListItem {
  leadSourceId?: string;
  leadSourceName?: string;
  campaignId?: string;
  campaignName?: string;
  stageBeforeClose?: Stage;
  stageChangedAt?: string;
  /** Forward stages the lead really reached, in path order; earlier ones missing from it were skipped. */
  reachedStages?: Stage[];
  referredByPartyId?: string;
  predecessorLeadId?: string;
  /** The policy (insurance record) that won this lead. */
  wonInsuranceRecordId?: string | null;
  openFollowUp?: FollowUp;
  createdAt: string;
  createdByName?: string;
  createdBy?: string;
}

export interface LeadActivity {
  id: string;
  leadId: string;
  type: ActivityType;
  occurredAt: string;
  recordedAt: string;
  /** Absent for a SYSTEM entry. */
  recordedBy?: string;
  /** Outcome code. */
  outcome?: string;
  outcomeLabel?: string;
  subDispositionLabel?: string;
  notes?: string;
  /** The case a SYSTEM entry is about. */
  insuranceRecordId?: string;
}

export interface ReferralEvent {
  occurredAt: string;
  actorName?: string;
  description: string;
}

export interface DueFollowUp {
  followUp: FollowUp;
  lead: LeadListItem;
}

/** `GET /leads/summary`: live counts (now) and counts within the period. */
export interface LeadSummary {
  open: number;
  overdueFollowUps: number;
  noFollowUp: number;
  /** Open leads with no logged (non-system) activity for over 7 days. */
  stale: number;
  created: number;
  won: number;
  lost: number;
  /** won / (won + lost) as a percent with one decimal; null when none closed in the period. */
  conversionPercent?: number | null;
}

/** Open leads needing attention, counted exactly as the leads summary counts them. */
export type LeadAttention = "OVERDUE_FOLLOW_UP" | "NO_FOLLOW_UP" | "STALE";

export interface LeadFilters {
  stage?: Stage;
  attention?: LeadAttention;
  lob?: Lob;
  priority?: Priority;
  followUpDueBy?: string;
  assigneeUserId?: string;
}

/** Person or company details sent when creating a customer or referrer. */
export interface PartyInput {
  type: PartyType;
  firstName?: string;
  middleName?: string;
  lastName?: string;
  gender?: Gender;
  dateOfBirth?: string;
  /** Sent in full; the server stores it encrypted and only ever returns it masked. */
  pan?: string;
  ckycNumber?: string;
  legalName?: string;
  gstin?: string;
  cin?: string;
  mobile?: string;
  email?: string;
  preferredLanguage?: string;
  /** Replaces the party's addresses when sent; omitted keeps them. */
  addresses?: PartyAddressInput[];
}

/** A party's postal address as sent: city and state come from the pincode. */
export interface PartyAddressInput extends AddressInput {
  kind: AddressKind;
  primary: boolean;
}

/** A party's postal address as read. */
export interface PartyAddress extends Address {
  id: string;
  kind: AddressKind;
  primary: boolean;
}

/** GET /parties/{id}: the party with the caller's visible leads. */
export interface PartyDetail {
  id: string;
  type: PartyType;
  displayName: string;
  firstName?: string;
  middleName?: string;
  lastName?: string;
  gender?: Gender;
  dateOfBirth?: string;
  panOnFile: boolean;
  /** e.g. XXXXX1234X; the full PAN comes from /parties/{id}/pan for users who may edit the party. */
  maskedPan?: string;
  ckycNumber?: string;
  legalName?: string;
  gstin?: string;
  cin?: string;
  mobile?: string;
  email?: string;
  preferredLanguage?: string;
  verified: boolean;
  possibleDuplicate: boolean;
  /** Suspected duplicates visible to the caller. */
  possibleDuplicateIds?: string[];
  addresses: PartyAddress[];
  version: number;
  leads?: { id: string; lob: Lob; stage: string }[];
}

export interface OpportunityInput extends LeadTerms {
  lob: Lob;
  priority: Priority;
  leadSourceId?: string;
  campaignId?: string;
}

/* ---- master data ---- */

export interface LeadSource {
  id: string;
  name: string;
  status: string;
}
export interface Campaign {
  id: string;
  name: string;
  leadSourceId: string;
  status: string;
}
/** A outcome offered for one lead (GET /leads/{id}/disposition-options). */
export interface DispositionOption {
  /** Outcome code. */
  outcome: string;
  label: string;
  /** Whether the customer was actually spoken to. */
  reached: boolean;
  targetStage?: Stage;
  /** Where logging it now takes the lead; absent when the stage stays. */
  movesTo?: Stage;
  requiresFollowUp: boolean;
  loss: boolean;
  /** The kinds of activity it can be logged on; offer it only for these. */
  activityTypes: ActivityType[];
  subDispositionRequired: boolean;
  subDispositions: { id: string; label: string }[];
}
export interface PartyMatch {
  matchedOn: string[];
  maskedMobile?: string;
  maskedEmail?: string;
  party: { id: string; type: PartyType; displayName?: string; firstName?: string; lastName?: string; legalName?: string };
}
