import type { BusinessType, CaseStage, InsurerCategory, Lob } from '../../lib/enums';
import type { FieldValue } from '../forms/types';

/** One stored section of a case, in the form API's shape (`GET /cases/{id}` → `sections[code]`). */
export interface CaseSection {
  values?: Record<string, FieldValue> | null;
  /** A non-repeatable insured-item section (a vehicle): its stored item's id, once saved. */
  itemId?: string | null;
  /** Repeatable sections only: insured items or nominee rows, in display order. */
  items?: CaseItem[] | null;
}

export interface CaseItem {
  id: string;
  /** The insured person's or nominee's party. */
  partyId?: string;
  /** A nominee only: the insured member it nominates for. */
  insuredItemId?: string | null;
  values: Record<string, FieldValue>;
}

/** A document attached to the case: a FILE field's answer (`fieldKey`) or a plain attachment. */
export interface CaseDocument {
  id: string;
  documentId: string;
  name: string;
  contentType: string;
  size: number;
  documentType?: string;
  fieldKey?: string;
  insuredItemId?: string;
  /** The NSTP requirement it answers, if any. */
  underwritingRequirementId?: string;
  uploadedAt: string;
}

export interface CaseStatusEvent {
  id: string;
  fromStage?: CaseStage;
  toStage: CaseStage;
  reasonKind?: string;
  reasonCode?: string;
  reasonLabel?: string;
  note?: string;
  actorUserId: string;
  /** The actor's display name, when known. */
  actorName?: string;
  occurredAt: string;
}

/** `GET /cases/{id}`: the header, the form values per section, documents and stage history. */
export interface CaseDetail {
  id: string;
  caseReference: string;
  stage: CaseStage;
  phase: 'PROPOSAL' | 'POLICY';
  lob: Lob;
  leadId?: string;
  proposerPartyId: string;
  proposerName?: string;
  insurerId: string;
  insurerName?: string;
  /** Absent when the case was recorded without the insurer's product. */
  productId?: string;
  /** The catalogue name, else the printed or typed name. */
  productName?: string;
  productNameInCatalogue?: boolean;
  /** As printed or typed; kept as evidence even when linked. */
  printedProductName?: string;
  productUin?: string;
  /** The product's variant; absent while a draft has not chosen one, or when the product has none. */
  variantId?: string;
  variantName?: string;
  /** The product has active variants and the case none: submit and issue are refused (VARIANT_REQUIRED). */
  variantRequired: boolean;
  /** Variants this case may be given: the product's active ones, plus its own when since withdrawn (`active` false). */
  variantOptions: { id: string; name: string; active: boolean }[];
  /** Plan types the product offers, plus the case's own when no longer offered. */
  planTypeOptions: { code: string; label: string }[];
  planTypeCode?: string;
  planTypeLabel?: string;
  /** Own damage only: our policy holding the active third-party cover, when linked. */
  activeTpRecordId?: string;
  businessType: BusinessType;
  ownerUserId: string;
  ownerName?: string;
  opsUserId?: string;
  opsUserName?: string;
  businessEntityId?: string;
  entityAppointmentId?: string;
  coverStartsOn?: string;
  coverEndsOn?: string;
  stageChangedAt: string;
  /** Whole days since `stageChangedAt` (business time zone). */
  daysInStage: number;
  submittedAt?: string;
  /** The last return for correction, while the case is back with its owner. */
  lastReturn?: CaseReturn;
  createdAt: string;
  /** Header values `visibleWhen` and the server rules read: business_type, plan_type, proposer_type, lob, … */
  context: Record<string, string>;
  sections: Record<string, CaseSection>;
  documents: CaseDocument[];
  history: CaseStatusEvent[];
  /** NSTP requirements, oldest first. */
  requirements: Requirement[];
  /** The policy facts once issued. */
  policy?: PolicyFacts;
  /** What the caller may do now (stage and permissions); the action bar offers only these. */
  allowedActions: CaseAction[];
  /** Another case on the same lead already issued the policy that won the lead. */
  /** `visible` false: the viewer can't open that case, so its reference and policy number are null. */
  leadWonBy?: { caseId: string; caseReference: string | null; policyNumber: string | null; cancelled: boolean; visible: boolean } | null;
  /** Other open proposals on this case's lead. */
  leadOpenProposals?: number;
  version: number;
}

/** A row of `GET /leads/{id}/cases` or `GET /cases`. */
export interface CaseSummary {
  id: string;
  caseReference: string;
  /** The policy number once issued. */
  policyNumber?: string | null;
  stage: CaseStage;
  lob: Lob;
  leadId?: string;
  proposerPartyId: string;
  proposerName?: string;
  insurerId: string;
  insurerName?: string;
  productId?: string;
  productName?: string;
  productNameInCatalogue?: boolean;
  variantId?: string;
  variantName?: string;
  planTypeCode?: string;
  ownerUserId: string;
  ownerName?: string;
  opsUserId?: string;
  opsUserName?: string;
  stageChangedAt: string;
  daysInStage: number;
  /** Last change to the case; the case list sorts by this. */
  updatedAt: string;
  /** Outstanding (OPEN or SUBMITTED) requirements. */
  openRequirements: number;
  /** Who the outstanding requirements wait on. */
  pendingWith: PendingWith[];
  /** The earliest due date of the outstanding requirements (ISO date). */
  nextRequirementDueOn?: string;
  lastReturn?: CaseReturn;
  createdAt: string;
  version: number;
}

/** What a user may do to a case now (`CaseAction` on the server). */
export type CaseAction =
  | 'EDIT'
  | 'SUBMIT'
  | 'WITHDRAW'
  /** A draft: change insurer, product, variant and plan type. */
  | 'CHANGE_PRODUCT'
  /** Operations, while the insurer has it: change the variant and plan type of the same product. */
  | 'CHANGE_VARIANT'
  | 'DELETE'
  | 'TAKE_OVER'
  | 'UNASSIGN'
  | 'RETURN'
  | 'MARK_NSTP'
  | 'MANAGE_REQUIREMENTS'
  | 'ISSUE'
  | 'REJECT';

export type PendingWith = 'CUSTOMER' | 'INSURER' | 'INTERNAL';
export type RequirementStatus = 'OPEN' | 'SUBMITTED' | 'CLOSED' | 'WAIVED';
export type RequirementResolution = 'ACCEPTED' | 'DECLINED';

/** The last return for correction: shown to the agent as "Returned: <reason>". */
export interface CaseReturn {
  reasonCode: string;
  reasonLabel?: string;
  note?: string;
  returnedAt: string;
}

/** An NSTP requirement (lifecycle §2.4). A counter-offer keeps its figures in `details` (decimals as strings). */
export interface Requirement {
  id: string;
  caseId: string;
  kind: string;
  kindLabel?: string;
  pendingWith: PendingWith;
  status: RequirementStatus;
  description?: string;
  insuredItemId?: string;
  raisedOn: string;
  dueOn?: string;
  closedAt?: string;
  resolution?: RequirementResolution;
  details: Record<string, unknown>;
  /** Stored document ids (`CaseDocument.documentId`) that answer it. */
  documentIds: string[];
}

export interface PolicyFacts {
  policyNumber: string;
  certificateNumber?: string;
  coverNoteNumber?: string;
  issuedOn: string;
  bookedOn: string;
  coverStartsOn: string;
  certificateMode: string;
  masterRecordId?: string;
}

/** Body of a new requirement (`POST /cases/{id}/nstp` items, `POST /cases/{id}/requirements`). */
export interface RequirementInput {
  kind: string;
  pendingWith: PendingWith;
  description?: string;
  dueOn?: string;
  insuredItemId?: string;
  details?: Record<string, unknown>;
  documentIds?: string[];
}

/** `GET /cases/summary`: live counts (now) and counts within the period. */
export interface CaseSummaryKpis {
  /** Drafts and proposals returned for correction. */
  inProgress: number;
  /** Submitted or under review. */
  submitted: number;
  /** In-progress proposals that were returned for correction. */
  returned: number;
  /** Open-queue proposals with an outstanding requirement pending with the customer. */
  requirementsWithCustomer: number;
  requirementsWithInsurer: number;
  submittedInPeriod: number;
  issued: number;
  rejectedOrWithdrawn: number;
  /** Mean days from the latest submission to issue, one decimal; null when none issued in the period. */
  avgDaysToIssue?: number | null;
}

/** `GET /cases/attention`: Today's cards. */
export interface CaseAttention {
  requirementsDue: AttentionBucket<DueRequirement>;
  returned: AttentionBucket<CaseSummary>;
  drafts: AttentionBucket<CaseSummary>;
}

export interface AttentionBucket<T> {
  count: number;
  items: T[];
}

export interface DueRequirement {
  requirementId: string;
  caseId: string;
  caseReference: string;
  proposerName?: string;
  kind: string;
  kindLabel?: string;
  pendingWith: PendingWith;
  dueOn?: string;
  description?: string;
}

/** The queue's filters as kept in the URL (`/proposals?view=&pendingWith=…`). */
export interface CaseQueueFilters {
  view?: QueueView;
  pendingWith?: PendingWith;
  insurerId?: string;
  lob?: Lob;
  ownerId?: string;
  /** The owner's name, for the filter chip only. */
  ownerName?: string;
  ops?: 'mine' | 'unassigned';
  minDays?: string;
  /** Free text: proposer name, mobile or email, insurer or product name. */
  q?: string;
}

/** Queue tabs: each a set of stages. `open` (the default) = submitted and under review. */
export type QueueView = 'open' | 'submitted' | 'review' | 'agent' | 'issued' | 'closed';
export type CaseInStageSort = 'asc' | 'desc';

/** `PATCH /cases/{id}/sections/{code}` → the saved section as stored, and the case's new version. */
export interface SectionSaveResult {
  section: string;
  version: number;
  values?: Record<string, FieldValue> | null;
  items?: CaseItem[] | null;
  warnings?: string[];
}

export interface StartCaseInput {
  insurerId: string;
  productId?: string;
  /** Typed product name; never together with `productId`. */
  productName?: string;
  /** The UIN as data. */
  productUin?: string;
  variantId?: string;
  planTypeCode?: string;
  businessType: BusinessType;
  businessEntityId?: string;
  entityAppointmentId?: string;
  /** Group health on a person's lead: the employer, existing or new; the lead's person becomes its SPOC. */
  proposerPartyId?: string;
  proposer?: { type: 'ORGANISATION'; legalName: string; mobile?: string; email?: string };
}

/** `PATCH /cases/{id}/product`: the choice restated in full (no product = recorded without one). */
export interface ChangeProductInput {
  insurerId: string;
  productId?: string;
  productName?: string;
  productUin?: string;
  variantId?: string;
  planTypeCode?: string;
  businessEntityId?: string;
  entityAppointmentId?: string;
}

/** An active variant of an offered product (e.g. Signature, Edge); it shares the product's UIN and plan types. */
export interface OfferedVariant {
  status?: 'ACTIVE' | 'WITHDRAWN';
  id: string;
  name: string;
  code?: string;
  sortOrder: number;
}

/** A product the tenant may sell (`GET /insurance-products?lob=`): ACTIVE, with a current UIN. */
export interface OfferedProduct {
  id: string;
  insurerId: string;
  insurerName: string;
  insurerCategory: InsurerCategory;
  lob: Lob;
  name: string;
  code?: string;
  certificateUnderMaster: boolean;
  paymentBeforeSubmit: boolean;
  status: 'ACTIVE' | 'INACTIVE' | 'WITHDRAWN';
  versions?: { id: string; uin: string; effectiveOn: string; withdrawnOn?: string; current: boolean }[];
  currentVersion?: { id: string; uin: string; effectiveOn: string; withdrawnOn?: string; current: boolean };
  planTypes: { code: string; label: string }[];
  /** Active variants, in order; empty when the product has none. */
  variants: OfferedVariant[];
}

export interface InsuranceCompany {
  id: string;
  code: string;
  name: string;
  category: InsurerCategory;
  status: 'ACTIVE' | 'INACTIVE';
}
