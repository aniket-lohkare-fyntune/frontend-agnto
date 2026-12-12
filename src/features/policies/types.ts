import type { CaseStage, Lob, PartyType } from '../../lib/enums';
import type { CaseDetail } from '../cases/types';
import type { FieldValue, SectionValues } from '../forms/types';

/** A row of `GET /policies`. */
export interface PolicySummary {
  id: string;
  caseReference: string;
  stage: CaseStage;
  lob: Lob;
  policyNumber: string;
  certificateNumber?: string;
  insurerId: string;
  insurerName?: string;
  productId: string;
  productName?: string;
  productNameInCatalogue?: boolean;
  variantName?: string;
  proposerPartyId: string;
  proposerName?: string;
  /** Motor: capitals, no spaces or hyphens. */
  registrationNumber?: string;
  /** Non-motor: what the policy covers in brief (a property's first location, a group policy's lives). */
  insuredSummary?: string;
  coverStartsOn?: string;
  /** The policy's cover end, or (motor) the earliest cover end: when it next needs renewing. */
  coverEndsOn?: string;
  /** Motor: the third-party cover end (usually later than coverEndsOn). */
  tpCoverEndsOn?: string;
  renewable: boolean;
  /** The last covered day once it has passed (issued policies only), as the policy sheet shows it. */
  expiredOn?: string;
  /** In force, expired, lapsed or cancelled: the list's one definition (also what the status filter and counts use). */
  listStatus?: PolicyListStatus;
  issuedOn?: string;
  ownerUserId: string;
  ownerName?: string;
  /** Absent for a direct booking. */
  leadId?: string;
  stageChangedAt: string;
  /** Endorsements the insurer approved, and the ones still open (draft or with the insurer). */
  endorsementsApproved?: number;
  endorsementsOpen?: number;
  /** Cancelled policies: why the insurer cancelled it (the reason's label). */
  cancellationReasonLabel?: string;
  /** Cancelled policies still open to reinstatement: the last day to record it. */
  reinstateUntil?: string;
  /** Cancelled policies whose renewal item another policy renewed ("Cancelled: Superseded"). */
  supersededBy?: SupersededBy;
}

export interface SupersededBy {
  policyId: string;
  policyNumber?: string;
}

export interface PolicyCancellation {
  servicingRequestId?: string;
  reasonCode?: string;
  reasonLabel?: string;
  effectiveOn?: string;
}

export type ReinstatementBlocker = 'WINDOW_CLOSED' | 'SUPERSEDED' | 'REFUND_RECORDED' | 'PROPOSAL_WITH_INSURER' | string;

export interface OverdueDue {
  dueId: string;
  instalmentNumber: number;
  dueOn: string;
  outstandingAmount: number;
  endorsementId?: string;
}

/** `GET /policies/{id}/reinstatement` and `PolicyDetail.reinstatement`. */
export interface Reinstatement {
  policyId: string;
  version: number;
  available: boolean;
  blockedBy: ReinstatementBlocker[];
  servicingRequestId?: string;
  cancelledOn?: string;
  windowEndsOn?: string;
  overdueAmount: number;
  overdueDues: OverdueDue[];
  lastPayment?: { paymentId: string; paymentModeCode?: string; paymentModeLabel?: string; externalReference?: string; paidOn?: string; amount?: number };
  refundWillBeVoided: boolean;
  draftsToDiscard: { caseId: string; caseReference: string; action: 'DELETE' | 'WITHDRAW' }[];
  renewalImpact?: string;
}

/** Body of `POST /policies/{id}/reinstatement`. */
export interface ReinstatePolicyInput {
  version: number;
  reinstatedOn: string;
  approvalDocumentId: string;
  coverStartsOn?: string;
  coverEndsOn?: string;
  note?: string;
}

export interface ReinstatementResult {
  id: string;
  policyId: string;
  servicingRequestId: string;
  reinstatedOn: string;
  approvalDocumentId: string;
  previousCoverStartsOn?: string;
  previousCoverEndsOn?: string;
  coverStartsOn?: string;
  coverEndsOn?: string;
  refundVoided: boolean;
  discardedCaseIds: string[];
  note?: string;
  occurredAt: string;
  policyVersion: number;
}

/** URL filters of the policy list. */
export type PolicyListStatus = 'IN_FORCE' | 'EXPIRED' | 'LAPSED' | 'CANCELLED';

/** `GET /policies/status-counts`: visible policies per list status; `all` is their sum. */
export interface PolicyStatusCounts {
  all: number;
  inForce: number;
  expired: number;
  lapsed: number;
  cancelled: number;
}

export interface PolicyFilters {
  q?: string;
  status?: PolicyListStatus;
  lob?: Lob;
  insurerId?: string;
  coverEndsFrom?: string;
  coverEndsTo?: string;
}

export interface PolicyCoverage {
  id: string;
  code: string;
  label?: string;
  /** The amounts' currency (ISO code) when not rupees: a travel policy's sum insured currency. */
  currency?: string;
  sumInsured?: number;
  limitAmount?: number;
  deductibleAmount?: number;
  startsOn?: string;
  endsOn?: string;
}

export interface PolicyNominee {
  id: string;
  insuredItemId?: string;
  name?: string;
  relationCode?: string;
  relationLabel?: string;
  sharePercent?: number;
  appointeeName?: string;
}

export interface PolicyInsured {
  id: string;
  kind: string;
  sectionCode: string;
  title?: string;
  partyId?: string;
  relationCode?: string;
  relationLabel?: string;
  registrationNumber?: string;
  coverStartsOn?: string;
  coverEndsOn?: string;
  coverages: PolicyCoverage[];
  nominees: PolicyNominee[];
}

export interface PolicyPremium {
  netPremium?: number;
  taxAmount?: number;
  grossPremium?: number;
  paymentFrequencyCode?: string;
  paymentFrequencyLabel?: string;
  schedule?: import('../payments/types').PremiumSchedule;
  components: { id: string; code: string; label?: string; kind?: 'PREMIUM' | 'DISCOUNT' | 'TAX'; amount: number; ratePercent?: number; coverageId?: string }[];
  /** What approved endorsements added (extra) and gave back (refund), gross. */
  endorsementPremium?: { extra?: number | null; refund?: number | null };
}

/** A member or nominee in `originalValues`; `values` is absent for an added one. */
export interface OriginalItem {
  sectionCode: string;
  itemId: string;
  values?: Record<string, FieldValue> | null;
}

/**
 * The printed values before the first approved endorsement, where they differ from today's. `values` and `blankFields` are
 * keyed by path: `SECTION`, or `SECTION[itemId]` for a member or nominee.
 */
export interface PolicyOriginalValues {
  endorsementId?: string;
  endorsementNumber?: string;
  originalProposerPartyId?: string;
  values?: Record<string, Record<string, FieldValue>>;
  blankFields?: Record<string, string[]>;
  addedItems?: OriginalItem[];
  removedItems?: OriginalItem[];
}

/** `GET /policies/{id}/versions/original|{endorsementId}`: the policy as it stood at one point, in the case's section shape. */
export interface PolicyVersion {
  policyId: string;
  endorsementId?: string;
  number?: string;
  approvedAt?: string;
  effectiveOn?: string;
  isLatest: boolean;
  versionLabel: string;
  capturedAt?: string;
  proposerPartyId?: string;
  proposerName?: string;
  sections: Record<string, import('../cases/types').CaseSection>;
  coverStartsOn?: string;
  coverEndsOn?: string;
  premium?: { netPremium?: number; taxAmount?: number; grossPremium?: number } & Record<string, unknown>;
}

export type CorrectionLineKind = 'FIELD' | 'PREMIUM_COMPONENT' | 'PRODUCT' | 'PRODUCT_VERSION' | 'PRODUCT_NAME' | 'VARIANT' | 'PLAN_TYPE';

/** One value a data correction changed; values in the form's value shape, absent when blank. */
export interface CorrectionLine {
  kind: CorrectionLineKind;
  fieldKey?: string;
  fieldLabel: string;
  sectionCode?: string;
  sectionLabel?: string;
  insuredItemId?: string;
  nomineeId?: string;
  itemTitle?: string;
  componentCode?: string;
  oldValue?: unknown;
  newValue?: unknown;
}

/** One data correction (`GET /policies/{id}/corrections`). */
export interface PolicyCorrection {
  id: string;
  reasonCode: string;
  reasonLabel?: string;
  note?: string;
  documentId?: string;
  documentName?: string;
  recordVersion: number;
  /** Absent for a system correction (a catalogue link or product merge); `actorName` is then "System". */
  actorUserId?: string;
  actorName?: string;
  occurredAt: string;
  lines: CorrectionLine[];
}

/** History: a stage transition, a data correction, a servicing event, a claim event, a renewal link or an endorsement, newest first. */
export interface PolicyHistoryEntry {
  kind: 'STATUS' | 'CORRECTION' | 'SERVICING' | 'CLAIM' | 'RENEWAL' | 'ENDORSEMENT';
  occurredAt: string;
  /** On the STATUS entry that brought a cancelled policy back into force. */
  reinstatement?: { reinstatedOn: string; approvalDocumentId: string; previousCoverStartsOn?: string; previousCoverEndsOn?: string; coverStartsOn?: string; coverEndsOn?: string; refundVoided: boolean; discardedCaseCount: number; note?: string };
  /** ENDORSEMENT: an endorsement the insurer approved, at the time it was recorded. */
  endorsement?: TimelineEndorsement;
  /** CLAIM: a claim reported on the policy, its intake completed, or a milestone of its status. */
  claim?: { claimId: string; claimReference?: string; kind: import('../claims/types').ClaimEventKind; status?: import('../claims/types').ClaimStatus; note?: string; actorName?: string };
  event?: CaseDetail['history'][number];
  correction?: PolicyCorrection;
  servicing?: { requestId: string; requestKind?: import('../servicing/types').ServicingKind; kind: import('../servicing/types').ServicingEventKind; note?: string; details?: Record<string, unknown>; actorName?: string };
  /** Set for RENEWAL: the other policy of the renewal pair. */
  renewal?: {
    /** FROM: this policy renews policyId; INTO: policyId renews this policy. */
    direction: 'FROM' | 'INTO';
    policyId: string;
    policyNumber?: string;
    caseReference?: string;
    /** OWN_DAMAGE, THIRD_PARTY or POLICY. */
    component?: string;
    expiresOn?: string;
    /** "In force", "Cancelled" or "Cancelled: Superseded". */
    statusLabel?: string;
  };
}

export interface TimelineEndorsement {
  endorsementId: string;
  endorsementNumber?: string;
  effectiveOn?: string;
  reasons?: string[];
  premiumChange?: 'NONE' | 'EXTRA' | 'REFUND';
  grossPremium?: number;
  actorName?: string;
  /** The caller still has follow-ups to do (the server checks the latest three approvals). */
  followUpsPending?: boolean;
}

/** Body of `POST /policies/{id}/corrections`. */
export interface CorrectPolicyInput {
  version: number;
  reasonCode: string;
  note?: string;
  documentId?: string;
  sections: Record<string, SectionValues>;
  /** No productId = recorded without the insurer's product. */
  product?: { productId?: string; variantId?: string; planTypeCode?: string; productName?: string };
  /** The printed UIN alone (omitted keeps it, empty clears it); never touches the product. */
  productUin?: string;
  /** The product text alone (no product block): never touches the product; blank clears it. */
  productName?: string;
}

/** `GET /policies/{id}`: the case in full (history newest first) plus the policy sheet's structured parts. */
export interface PolicyDetail extends CaseDetail {
  /** Status events and data corrections in one timeline, newest first. */
  timeline: PolicyHistoryEntry[];
  booked: boolean;
  odCoverEndsOn?: string;
  tpCoverEndsOn?: string;
  insured: PolicyInsured[];
  /** Covers of the whole policy (also listed with the first insured item); a group health policy has only these. */
  coverages?: PolicyCoverage[];
  /** Locations (property, jeweller's block) and marine cargo: the sum insured of every location and policy cover together. */
  totalSumInsured?: number | null;
  /** Group health: the lives covered at inception. */
  totalLives?: number | null;
  /** What the policy is recognised by besides the customer, as on the list row (a trip, a cargo's route, worker totals). */
  insuredSummary?: string;
  /** Nominees of the whole policy. */
  nominees: PolicyNominee[];
  premium: PolicyPremium;
  /** Free look and the open cancellation or exit request. */
  servicing?: import('../servicing/types').PolicyServicing;
  /** Own damage only: our policy holding the active third-party cover, when linked. */
  activeTpPolicy?: LinkedPolicy;
  /** Own-damage-only policies whose third-party cover is this policy. */
  ownDamagePolicies?: LinkedPolicy[];
  /** Whether a renewal item can be opened or started. */
  renewable: boolean;
  /** How many endorsements were approved, and the ones still open. */
  endorsements?: import('../endorsements/types').PolicyEndorsements;
  /** Printed values before the first approved endorsement, where they differ; null/absent before the first. */
  originalValues?: PolicyOriginalValues | null;
  /** A cancelled policy: why and from when. */
  cancellation?: PolicyCancellation | null;
  /** A cancelled policy: whether it can be reinstated and what that involves. */
  reinstatement?: Reinstatement | null;
  supersededBy?: SupersededBy | null;
  /** Booking only: things to know, e.g. a gap in cover after a cancelled renewal. */
  warnings?: string[];
}

/** Another policy of ours linked through the active third-party cover. */
export interface LinkedPolicy {
  id: string;
  policyNumber?: string;
  planTypeLabel?: string;
  stage: import('../../lib/enums').CaseStage;
  coverStartsOn?: string;
  /** The third-party end for the TP holder, the own-damage end for an own-damage policy. */
  coverEndsOn?: string;
}

/** A new proposer created with the booking. */
export interface NewProposer {
  type: PartyType;
  firstName?: string;
  lastName?: string;
  legalName?: string;
  mobile?: string;
  email?: string;
}

/** Body of `POST /policies`. */
export interface BookPolicyInput {
  /** The renewal item this booking renews. */
  renewalItemId?: string;
  premiumSchedule?: import('../payments/types').PremiumSchedule;
  initialPayment?: import('../payments/types').InstalmentPaymentInput;
  extractionId?: string;
  /** Why this is not a duplicate, after the server flagged a possible one (POSSIBLE_DUPLICATE_POLICY). */
  duplicateOverrideReason?: string;
  productUin?: string;
  /** A product the catalogue lacks, as printed or typed; never sent with productId. */
  productName?: string;
  extractionItems?: Record<string,number>;
  bookingReview?: { acknowledged:boolean; unresolvedVariantReason?:string;headerCorrections?:Record<string,string> };
  proposerPartyId?: string;
  proposer?: NewProposer;
  lob: Lob;
  insurerId: string;
  /** Optional: the insurer's product from the catalogue. */
  productId?: string;
  variantId?: string;
  planTypeCode?: string;
  businessType: string;
  /** Own damage only: our policy holding the active third-party cover. */
  activeTpRecordId?: string;
  businessEntityId?: string;
  entityAppointmentId?: string;
  sections: Record<string, SectionValues>;
}

/** `GET /policies/summary`: the KPI strip (cancelled policies count nowhere). */
export interface PolicyKpis {
  /** Issued and not past the cover end. */
  inForce: number;
  /** Booked in the period (by booking date). */
  booked: number;
  /** Gross premium of those, rupees; new business and renewals (renewal + rollover) apart. */
  grossPremium: number;
  grossPremiumNew: number;
  grossPremiumRenewal: number;
}
