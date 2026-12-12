import type { CaseStage, Lob, LobGroup } from '../../lib/enums';
import type { SectionValues } from '../forms/types';

/**
 * Mirrors com.fyntune.brocore.enums.Claim*; the codes are the API contract. A claim is a record of what the insurer
 * did: the portal never decides, pays or derives a status.
 */
export type ClaimStatus =
  | 'INITIATED'
  | 'DOCUMENTS_PENDING'
  | 'SUBMITTED'
  | 'UNDER_REVIEW'
  | 'QUERY_RAISED'
  | 'APPROVED'
  | 'PARTIALLY_SETTLED'
  | 'SETTLED'
  | 'REJECTED'
  | 'WITHDRAWN';
export type ClaimIntakeState = 'DRAFT' | 'COMPLETE';
export type ClaimEntryMode = 'LIVE' | 'HISTORICAL';
export type ClaimRoute = 'CASHLESS' | 'REIMBURSEMENT' | 'NETWORK' | 'LIABILITY' | 'FIXED_BENEFIT';
export type ClaimChannel = 'PHONE' | 'EMAIL' | 'WHATSAPP' | 'IN_PERSON' | 'LETTER' | 'OTHER';
export type ClaimUrgency = 'NORMAL' | 'URGENT';
/** Information only: a concern never refuses a claim. */
export type ClaimCoverConcern = 'OUTSIDE_COVER_DATES' | 'POLICY_CANCELLED_BEFORE_EVENT' | 'PRODUCT_UNKNOWN' | 'COVER_NOT_RECORDED' | 'LATE_REPORT';
export type ClaimIssuerKind = 'INSURER' | 'TPA';
export type ClaimLinkKind = 'SAME_INCIDENT' | 'DUPLICATE_OF' | 'SUPPLEMENTARY';
export type ClaimContactChannel = 'CALL' | 'EMAIL' | 'WHATSAPP' | 'SMS' | 'IN_PERSON' | 'OTHER';
export type ClaimContactAudience = 'CUSTOMER' | 'INSURER' | 'TPA' | 'HOSPITAL' | 'GARAGE' | 'OTHER';
export type ClaimAction =
  | 'EDIT'
  | 'COMPLETE'
  | 'DELETE'
  | 'LINK_POLICY'
  | 'ASSIGN'
  | 'ASSIGN_TO_ME'
  | 'SET_NEXT_ACTION'
  | 'LOG_CONTACT'
  | 'ADD_DOCUMENT'
  | 'LOWER_DOCUMENT_SENSITIVITY'
  | 'RECORD_INSURER_UPDATE'
  | 'RAISE_QUERY'
  | 'RESOLVE_QUERY'
  | 'LINK_CLAIM'
  | 'UNLINK_CLAIM'
  | 'VIEW_SENSITIVE';
export type ClaimEventKind =
  | 'CREATED'
  | 'INTAKE_COMPLETED'
  | 'UPDATED'
  | 'REPORTED_AT_CORRECTED'
  | 'POLICY_LINKED'
  | 'ASSIGNED'
  | 'UNASSIGNED'
  | 'NEXT_ACTION_SET'
  | 'CONTACT_LOGGED'
  | 'LINKED'
  | 'UNLINKED'
  | 'DUPLICATE_DISMISSED'
  | 'DOCUMENT_ADDED'
  | 'DOCUMENT_UPDATED'
  | 'DOCUMENT_SUPERSEDED'
  | 'DOCUMENT_SENSITIVITY_CHANGED'
  | 'INSURER_UPDATE'
  | 'QUERY_RAISED'
  | 'QUERY_RESOLVED';
export type ClaimListView = 'MINE' | 'UNASSIGNED' | 'TEAM' | 'ALL' | 'DRAFTS';
export type ClaimChip = 'NEEDS_ACTION' | 'URGENT' | 'OVERDUE' | 'QUERY_RAISED' | 'UNASSIGNED';
export type DocumentSensitivity = 'GENERAL' | 'MEDICAL' | 'LEGAL' | 'BANK';
export type ClaimQueryStatus = 'OPEN' | 'RESOLVED';

/** One line of the queue (`ClaimRow`). */
export interface ClaimRow {
  id: string;
  reference: string;
  status?: ClaimStatus;
  intakeState: ClaimIntakeState;
  entryMode?: ClaimEntryMode;
  lob?: Lob;
  benefitCode?: string;
  route?: ClaimRoute;
  policyId?: string;
  insurerName?: string;
  policyNumber?: string;
  insurerClaimNumber?: string;
  insuredName?: string;
  customerPartyId?: string;
  customerName?: string;
  handlerUserId?: string;
  handlerName?: string;
  nextAction?: string;
  nextActionDueAt?: string;
  urgency?: ClaimUrgency;
  channel?: ClaimChannel;
  reportedAt?: string;
  eventOn?: string;
  coverConcerns?: ClaimCoverConcern[];
  openQueries?: number;
  /** Days the longest open query has been open; null/absent when none is open. */
  queryDaysOpen?: number | null;
  createdAt?: string;
}

/** `GET /claims/summary`; month figures follow the IST month. */
export interface ClaimSummary {
  view?: ClaimListView;
  total: number;
  needsAction: number;
  urgent: number;
  overdue: number;
  queryRaised: number;
  unassignedInView: number;
  mine: number;
  unassigned: number;
  team: number;
  all: number;
  drafts: number;
  receivedThisMonth: number;
  settledThisMonth?: number | null;
  paidThisMonth?: number | null;
}

export interface ClaimPolicySnapshot {
  policyId: string;
  policyNumber: string;
  lob: Lob;
  stage: CaseStage;
  insurerId: string;
  insurerName?: string;
  productId?: string;
  productName?: string;
  uin?: string;
  variantName?: string;
  planTypeCode?: string;
  customerPartyId?: string;
  customerName?: string;
  coverStartsOn?: string;
  coverEndsOn?: string;
  odStartsOn?: string;
  odEndsOn?: string;
  tpStartsOn?: string;
  tpEndsOn?: string;
  activeTpRecordId?: string;
  cancellationEffectiveOn?: string;
  lifeStatus?: string;
  insuredItems: { id: string; kind: string; displayName?: string }[];
  /** {@code currency}: the sum insured's ISO code when not rupees (a travel policy's sum insured currency). */
  coverages: { code: string; insuredItemId?: string; currency?: string; sumInsured?: number; startsOn?: string; endsOn?: string }[];
  nominees: {
    partyId: string;
    name?: string;
    relationCode?: string;
    sharePercent?: number;
    appointeePartyId?: string;
    appointeeName?: string;
    appointeeRelationship?: string;
  }[];
}

export interface ClaimLink {
  id: string;
  claimId: string;
  /** False when the other claim is outside the viewer's scope: its reference and status are not shown. */
  visible: boolean;
  reference?: string;
  status?: ClaimStatus;
  kind: ClaimLinkKind;
  reason?: string;
  createdAt?: string;
}

/**
 * The latest statement of the insurer or TPA. Every amount and date is optional: absent means "not reported", and
 * nothing is computed across them.
 */
export interface ClaimInsurerUpdate {
  status: ClaimStatus;
  source: ClaimIssuerKind;
  sourceName: string;
  updatedOn: string;
  insurerClaimNumber?: string;
  reference?: string;
  registeredOn?: string;
  approvedOn?: string;
  settledOn?: string;
  claimedAmount?: number;
  approvedAmount?: number;
  settledAmount?: number;
  tdsAmount?: number;
  deductedAmount?: number;
  paidAmount?: number;
  /** Ids of documents on this claim (`ClaimDocument.documentId`): the insurer's letters. */
  documentIds?: string[];
  /** The benefit's outcome facts (registry OUTCOME sections), as the insurer stated them; replaced whole by each update. */
  outcome?: Record<string, SectionValues>;
  note: string;
  recordedAt: string;
}

/** A simple insurer query: documents or information asked for, answered by a letter. */
export interface ClaimQuery {
  id: string;
  raisedOn: string;
  insurerRef?: string;
  documentsAsked: string[];
  documentsAskedLabels: string[];
  askedText?: string;
  note?: string;
  expectedBy?: string;
  status: ClaimQueryStatus;
  resolvedOn?: string;
  resolutionNote?: string;
  resolutionDocumentIds?: string[];
  daysOpen?: number;
  version: number;
}

export type SuggestedPolicyAction =
  | { kind: 'CANCEL_POLICY'; label: string; reason: string; policyId: string; endpoint: string; prefill: { kind: 'CANCELLATION'; reasonCode?: string; requestedEffectiveOn?: string; note?: string } }
  | { kind: 'LIFE_STATUS'; label: string; reason: string; policyId: string; endpoint: string; prefill: { expectedCurrent: string; status: string; effectiveOn?: string; insurerReference?: string; note?: string } };

/** `GET /claims/{id}` (`ClaimView`). */
export interface Claim {
  id: string;
  reference: string;
  entryMode?: ClaimEntryMode;
  intakeState: ClaimIntakeState;
  status?: ClaimStatus;
  insurerUpdate?: ClaimInsurerUpdate;
  policyId?: string;
  policyVisible: boolean;
  policyHint?: string;
  policySnapshot?: ClaimPolicySnapshot;
  snapshotAt?: string;
  policyChangedSinceIntake: boolean;
  insuredItemId?: string;
  insuredItemName?: string;
  customerPartyId?: string;
  customerName?: string;
  lob?: Lob;
  benefitCode?: string;
  benefitLabel?: string;
  route?: ClaimRoute;
  eventOn?: string;
  eventAt?: string;
  eventDateUnknown: boolean;
  reportedAt?: string;
  channel?: ClaimChannel;
  reporterPartyId?: string;
  reporterName?: string;
  reporterMobile?: string;
  reporterRelation?: string;
  urgency?: ClaimUrgency;
  description?: string;
  details?: Record<string, SectionValues>;
  handlerUserId?: string;
  handlerName?: string;
  nextAction?: string;
  nextActionDueAt?: string;
  coverConcerns?: ClaimCoverConcern[];
  duplicateSuggestions: number;
  queries: ClaimQuery[];
  openQueries?: number;
  /** Redacted per viewer: a restricted document has no name, type or size. */
  documents?: ClaimDocument[];
  links: ClaimLink[];
  /** Policy actions the claim's outcome suggests; nothing happens until the user confirms in the existing sheet. */
  suggestedPolicyActions?: SuggestedPolicyAction[];
  allowedActions: ClaimAction[];
  createdBy?: string;
  createdByName?: string;
  createdAt?: string;
  version: number;
}

/** A document on a claim. A restricted one (MEDICAL/LEGAL/BANK without claim:sensitive) has no name, type or size. */
export interface ClaimDocument {
  /** The claim_document id: what a PATCH or supersede names. */
  id: string;
  /** The document's own id: what an insurer update's letters and a query's resolution name. */
  documentId: string;
  documentTypeCode?: string;
  documentTypeLabel?: string;
  fileName?: string;
  contentType?: string;
  sizeBytes?: number;
  sensitivity: DocumentSensitivity;
  restricted: boolean;
  supersededBy?: string;
  note?: string;
  addedBy?: string;
  addedByName?: string;
  addedAt?: string;
  version: number;
}

export interface ClaimEvent {
  id: string;
  kind: ClaimEventKind;
  note?: string;
  /** INSURER_UPDATE: `{ previousInsurerUpdate, insurerUpdate }`. */
  details?: Record<string, unknown>;
  actorUserId?: string;
  actorName?: string;
  occurredAt: string;
  recordedAt?: string;
  source?: string;
}

export interface ClaimDuplicate {
  claimId: string;
  reference: string;
  status?: ClaimStatus;
  eventOn?: string;
  daysApart: number;
}

/** `GET /claim-benefits`. */
export interface ClaimBenefit {
  code: string;
  label: string;
  lobGroup: LobGroup;
  fixedBenefit: boolean;
  routes: ClaimRoute[];
  requiresCoverage: string[];
  excludedPlanTypes: string[];
  /** False when the claim names none of the policy's insured items (the server refuses one): marine, WC, a JB transit loss. */
  namesItem: boolean;
  /** The policy itself is the cover (workmen's compensation). */
  coveredByPolicy: boolean;
  available: boolean;
  coverConcern?: ClaimCoverConcern;
}

/** `GET /claim-benefits/{benefit}/document-types`: every claim document type; the benefit's LOB group suggests some. */
export interface ClaimDocumentType {
  code: string;
  label: string;
  defaultSensitivity?: DocumentSensitivity;
  /** The MIME types a file of this type may be (a stock or wage register may be a spreadsheet). */
  acceptedMime?: string[];
  suggested?: boolean;
}

/** The URL state of the queue. */
export interface ClaimFilters {
  view?: ClaimListView;
  chip?: ClaimChip;
  q?: string;
  page?: number;
  lobGroup?: LobGroup;
  lob?: Lob;
  insurerId?: string;
  handlerId?: string;
  status?: ClaimStatus[];
  eventFrom?: string;
  eventTo?: string;
  reportedFrom?: string;
  reportedTo?: string;
}

/** Body of `POST /claims` and `PUT /claims/{id}/intake` (PUT: every key sent, null to clear). */
export interface ClaimIntakeBody {
  version?: number;
  policyId: string | null;
  insuredItemId: string | null;
  customerPartyId: string | null;
  policyHint: string | null;
  lob: Lob | null;
  benefitCode: string | null;
  route: ClaimRoute | null;
  eventOn: string | null;
  eventAt: string | null;
  eventDateUnknown: boolean;
  reportedAt: string | null;
  channel: ClaimChannel | null;
  reporterPartyId: string | null;
  reporterName: string | null;
  reporterMobile: string | null;
  reporterRelation: string | null;
  urgency: ClaimUrgency;
  description: string | null;
  details: Record<string, SectionValues> | null;
}

/** `GET /claims/assignees`. */
export interface ClaimAssignee {
  id: string;
  fullName: string;
}
