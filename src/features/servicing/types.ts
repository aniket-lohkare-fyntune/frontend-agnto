import type { Lob } from '../../lib/enums';

export type ServicingKind = 'CANCELLATION' | 'FREE_LOOK' | 'SURRENDER' | 'DISCONTINUANCE';
export type ServicingStatus = 'REQUESTED' | 'SUBMITTED' | 'ACCEPTED' | 'REJECTED' | 'WITHDRAWN';
export type RefundStatus = 'NOT_DUE' | 'EXPECTED' | 'CONFIRMED' | 'PAID' | 'DISPUTED';
export type RefundBasis = 'PRO_RATA' | 'SHORT_PERIOD' | 'FREE_LOOK' | 'INSURER_QUOTED' | 'NONE';
export type RequesterKind = 'CUSTOMER' | 'AUTHORISED_REPRESENTATIVE' | 'INSURER' | 'FINANCIER';
export type ServicingChannel = 'EMAIL' | 'PHONE' | 'IN_PERSON' | 'LETTER' | 'INSURER_NOTICE';
export type ServicingEventKind = 'REQUESTED' | 'SUBMITTED' | 'ACCEPTED' | 'REJECTED' | 'WITHDRAWN' | 'APPLIED' | 'REFUND_UPDATED' | 'REINSTATED';

export const KIND: Record<ServicingKind, string> = {
  CANCELLATION: 'Cancellation',
  FREE_LOOK: 'Free-look return',
  SURRENDER: 'Surrender',
  DISCONTINUANCE: 'Discontinuance (ULIP)',
};
export const STATUS: Record<ServicingStatus, string> = {
  REQUESTED: 'Request taken',
  SUBMITTED: 'With the insurer',
  ACCEPTED: 'Accepted',
  REJECTED: 'Rejected by insurer',
  WITHDRAWN: 'Withdrawn',
};
export const REFUND_STATUS: Record<RefundStatus, string> = {
  NOT_DUE: 'No refund due',
  EXPECTED: 'Refund expected',
  CONFIRMED: 'Refund confirmed',
  PAID: 'Refund paid',
  DISPUTED: 'Refund disputed',
};
export const REQUESTER: Record<RequesterKind, string> = {
  CUSTOMER: 'Customer',
  AUTHORISED_REPRESENTATIVE: 'Authorised representative',
  INSURER: 'Insurer',
  FINANCIER: 'Financier',
};
export const CHANNEL: Record<ServicingChannel, string> = {
  EMAIL: 'Email',
  PHONE: 'Phone',
  IN_PERSON: 'In person',
  LETTER: 'Letter',
  INSURER_NOTICE: 'Insurer notice',
};

export interface ServicingRefund {
  status: RefundStatus;
  basis: RefundBasis;
  estimatedAmount?: number;
  confirmedAmount?: number;
  confirmedOn?: string;
  paidAmount?: number;
  paidOn?: string;
  paymentReference?: string;
  note?: string;
  outstandingAmount?: number;
  version: number;
}

export interface ServicingRequest {
  id: string;
  policyId: string;
  policyNumber?: string;
  lob: Lob;
  insurerName?: string;
  customerName?: string;
  kind: ServicingKind;
  status: ServicingStatus;
  reasonCode: string;
  reasonLabel?: string;
  note?: string;
  requesterKind: RequesterKind;
  requesterName?: string;
  channel: ServicingChannel;
  receivedAt: string;
  requestedEffectiveOn?: string;
  documentReceivedOn?: string;
  freeLookEndsOn?: string;
  receiptUnverified: boolean;
  submittedAt?: string;
  insurerReference?: string;
  decidedAt?: string;
  effectiveOn?: string;
  decisionNote?: string;
  withdrawnAt?: string;
  appliedAt?: string;
  scheduled: boolean;
  unpaidDuesAmount?: number;
  /** The refund bases a decision may use (the policy's servicing rule, plus insurer-quoted and none). */
  refundBases?: RefundBasis[];
  refund?: ServicingRefund;
  takenByUserId?: string;
  version: number;
  events?: { kind: ServicingEventKind; note?: string; details?: Record<string, unknown>; actorName?: string; occurredAt: string }[];
}

/** The policy's free look and open request (on the policy detail). */
export interface PolicyServicing {
  freeLookApplicable: boolean;
  documentReceivedOn?: string;
  freeLookEndsOn?: string;
  freeLookReason?: string;
  activeRequestId?: string;
  activeRequestKind?: ServicingKind;
  activeRequestStatus?: ServicingStatus;
  scheduledEffectiveOn?: string;
  /** The last cover day once it has passed: an expired policy takes no cancellation or exit. */
  expiredOn?: string;
}

export interface ServicingCaptureInput {
  kind: ServicingKind;
  reasonCode?: string;
  note?: string;
  requesterKind: RequesterKind;
  requesterName?: string;
  channel: ServicingChannel;
  requestedEffectiveOn?: string;
  documentReceivedOn?: string;
}

export type LifePolicyStatus = 'IN_FORCE' | 'LAPSED' | 'PAID_UP' | 'REVIVED' | 'DISCONTINUED' | 'SURRENDERED' | 'MATURED' | 'TERMINATED_ON_DEATH' | 'PREMIUM_WAIVED';
export const LIFE_STATUS: Record<LifePolicyStatus, string> = {
  IN_FORCE: 'In force',
  LAPSED: 'Lapsed',
  PAID_UP: 'Paid-up',
  REVIVED: 'Revived',
  DISCONTINUED: 'Discontinued',
  SURRENDERED: 'Surrendered',
  MATURED: 'Matured',
  TERMINATED_ON_DEATH: 'Terminated on death',
  PREMIUM_WAIVED: 'Premiums waived',
};

/** Statuses that read as healthy on a badge. */
export const LIFE_STATUS_OK: LifePolicyStatus[] = ['IN_FORCE', 'REVIVED', 'PREMIUM_WAIVED'];

export interface LifeStatus {
  current: LifePolicyStatus;
  since?: string;
  possibleLapse: boolean;
  overdueSince?: string;
  allowedNext: LifePolicyStatus[];
  history: { id: string; status: LifePolicyStatus; effectiveOn: string; insurerReference?: string; documentId?: string; note?: string; revivalInterestAmount?: number; healthDeclarationDocumentId?: string; actorName?: string; occurredAt: string }[];
  revival?: LifeRevival;
}

export interface LifeRevival {
  available: boolean;
  /** DUES_PENDING, PERIOD_OVER or NOT_APPLICABLE. */
  blockedBy: string[];
  overdueAmount?: number;
  overdueCount: number;
  overdueDues: { dueId: string; instalmentNumber: number; dueOn: string; outstandingAmount: number; endorsementId?: string }[];
  revivalEndsOn?: string;
}

/** `GET /servicing-requests/summary`: the cancellations KPI strip. */
export interface ServicingKpis {
  /** Requested or sent to the insurer, not yet decided. */
  open: number;
  /** Sent to the insurer, awaiting its decision. */
  awaitingInsurer: number;
  /** Refunds the insurer confirmed that are not yet paid to the customer. */
  refundsOutstanding: number;
  /** Requests taken in the period. */
  received: number;
  /** Requests the insurer accepted in the period. */
  accepted: number;
  /** Refunds paid to customers in the period, rupees. */
  refundsPaidAmount: number;
}
