import type { Lob } from '../../lib/enums';
import type { FormDefinition } from '../forms/types';

/** DRAFT → WITH_INSURER → APPROVED | REJECTED; WITHDRAWN from any open status. */
export type EndorsementStatus = 'DRAFT' | 'WITH_INSURER' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
export type PremiumChange = 'NONE' | 'EXTRA' | 'REFUND';
export type PremiumApplication = 'ONE_TIME' | 'NEW_INSTALMENT';
export type RefundStatus = 'EXPECTED' | 'RECEIVED';
export type EndorsementCard = 'DETAILS' | 'SECTION' | 'TRANSFER' | 'PREMIUM' | 'DOCUMENTS';
export type LineAction = 'CHANGE_FIELD' | 'ADD_ITEM' | 'REMOVE_ITEM' | 'CHANGE_PROPOSER';
export type EndorsementEventType =
  | 'RAISED' | 'SAVED' | 'SENT' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN' | 'ASSIGNED' | 'UNASSIGNED' | 'REFUND_UPDATED' | 'CORRECTED' | 'FOLLOW_UP';

/** LIVE: raised in this app. HISTORICAL: migrated from the previous system (read-only, may have no letter or reason). */
export type EntryMode = 'LIVE' | 'HISTORICAL';

/** A row of `GET /endorsements` and `GET /policies/{id}/endorsements`. */
export interface EndorsementRow {
  id: string;
  endorsementNumber?: string;
  status: EndorsementStatus;
  entryMode?: EntryMode;
  policyId: string;
  policyNumber?: string;
  coverNoteNumber?: string;
  customerPartyId?: string;
  customerName?: string;
  lob: Lob;
  insurerId?: string;
  insurerName?: string;
  reasons: string[];
  raisedAt: string;
  raisedByUserId?: string;
  raisedByName?: string;
  assigneeUserId?: string;
  assigneeName?: string;
  premiumChange?: PremiumChange;
  withInsurerOn?: string;
  ageingDays?: number;
  aged: boolean;
  /** The caller may work it (the server's editor rule); the only truth for Continue / View. */
  editable: boolean;
  version: number;
}

export interface EndorsementPage {
  content: EndorsementRow[];
  /** Cursor of the next page; absent on the last. */
  next?: string;
}

export interface EndorsementSummary {
  mine: number;
  unassigned: number;
  all: number;
  aged: number;
  /** Open ones that have been with the insurer for 30+ days (the reminder bar). */
  withInsurerAged: number;
  approvedThisMonth: number;
  netPremiumThisMonth?: number;
}

export type EndorsementTab = 'mine' | 'unassigned' | 'all';

/** URL filters of the queue. */
export interface EndorsementFilters {
  tab: EndorsementTab;
  /** Undefined (all), OPEN (in progress), CLOSED or one status. */
  status?: string;
  lob?: Lob;
  aged?: boolean;
  q?: string;
}

export interface ReasonDocument {
  id: string;
  name: string;
  mandatory: boolean;
  sortOrder: number;
}

/** `GET /endorsement-reasons?lob=`: the LOB's reasons, then the system "Other" option. */
export interface EndorsementReason {
  id?: string;
  lob: Lob;
  name: string;
  helpText?: string;
  suggestedSections?: string[];
  other: boolean;
  textMaxLength?: number;
  documents: ReasonDocument[];
}

export interface Person {
  userId?: string;
  name?: string;
}

export interface EndorsementLine {
  id: string;
  action: LineAction;
  sectionCode?: string;
  sectionLabel?: string;
  fieldKey?: string;
  fieldLabel?: string;
  insuredItemId?: string;
  nomineeId?: string;
  /** Draft key of a member or nominee that does not exist yet. */
  itemRef?: string;
  itemTitle?: string;
  oldValue?: unknown;
  newValue?: unknown;
  currentValue?: unknown;
  changedSinceDraft: boolean;
  notEndorsableAnyMore: boolean;
  source?: string;
  /** ADD_ITEM only: the new item's values in form order, labelled. */
  values?: { key: string; label: string; value: unknown }[];
  /** A group health lives count line: how many lives were added and deleted. */
  details?: { added?: number; deleted?: number } | null;
}

export interface AttachedFile {
  documentId: string;
  name?: string;
  slotName?: string;
}

export interface DocumentSlot {
  name: string;
  mandatory: boolean;
  reasons: string[];
  reasonDocumentIds: string[];
  attached?: AttachedFile;
}

export interface EndorsementPremium {
  netPremium?: number;
  taxAmount?: number;
  grossPremium?: number;
  newInstalmentAmount?: number;
  newInstalmentFrom?: string;
  paymentNow?: { paid?: boolean; paymentModeCode?: string; paidOn?: string; reference?: string; chequeNumber?: string; chequeDatedOn?: string; bankName?: string };
  /** What "paid now" will record on approval. */
  paidNowAmount?: number;
}

export interface EndorsementRefund {
  status: RefundStatus;
  amount?: number;
  receivedAmount?: number;
  receivedOn?: string;
  reference?: string;
}

export interface EndorsementTransfer {
  /** NONE: nothing saved; EXISTING: a customer was picked; NEW: a new owner's details were typed. */
  mode?: 'NONE' | 'EXISTING' | 'NEW';
  /** The typed details of a new owner as saved; the PAN is masked. Only with mode NEW. */
  newProposer?: Partial<NewProposerInput>;
  currentProposerPartyId?: string;
  currentProposerName?: string;
  newProposerPartyId?: string;
  newProposerName?: string;
  rcTransferOn?: string;
}

/** What the caller may do with the endorsement now; the buttons come from here, never from a client guess. */
export interface EndorsementActions {
  edit: boolean;
  assign: boolean;
  withdraw: boolean;
  send: boolean;
  decide: boolean;
  raiseAgain: boolean;
  refund: boolean;
}

export interface LaterApproved {
  endorsementId: string;
  number?: string;
  approvedAt?: string;
}

export interface EndorsementWarning {
  code: 'RC_TRANSFER_LATE' | 'LINKED_TP_POLICY' | 'OWNER_DRIVER_NOMINEE' | string;
  message: string;
}

export interface EndorsementEvent {
  type: EndorsementEventType;
  fromStatus?: EndorsementStatus;
  toStatus?: EndorsementStatus;
  actorUserId?: string;
  actorName?: string;
  note?: string;
  payload?: Record<string, unknown>;
  occurredAt: string;
}

/** `GET|PATCH /endorsements/{id}` and every action's answer. */
export interface EndorsementView {
  id: string;
  endorsementNumber?: string;
  status: EndorsementStatus;
  entryMode?: EntryMode;
  version: number;
  policy: {
    id: string;
    policyNumber?: string;
    coverNoteNumber?: string;
    lob: Lob;
    lobLabel?: string;
    insurerId?: string;
    insurerName?: string;
    productName?: string;
    planTypeLabel?: string;
    customerPartyId?: string;
    customerName?: string;
    coverStartsOn?: string;
    coverEndsOn?: string;
    /** The policy's version now; sent back with the decision. */
    version: number;
  };
  reasons: { reasonId?: string; name: string; otherText?: string }[];
  remark?: string;
  premiumChange?: PremiumChange;
  financial: boolean;
  premiumApplication?: PremiumApplication;
  lines: EndorsementLine[];
  documents: { letterDocumentId?: string; letterName?: string; slots: DocumentSlot[]; supporting: AttachedFile[] };
  premium?: EndorsementPremium;
  refund?: EndorsementRefund;
  transfer?: EndorsementTransfer;
  warnings: EndorsementWarning[];
  assignee?: Person;
  raisedBy?: Person;
  raisedAt: string;
  withInsurerOn?: string;
  effectiveOn?: string;
  issuedOn?: string;
  rejectionReason?: string;
  withdrawNote?: string;
  decidedAt?: string;
  decidedBy?: Person;
  ageingDays?: number;
  aged: boolean;
  /** The caller may edit it (same as `actions.edit`). */
  editable: boolean;
  actions: EndorsementActions;
  /** Approved only: the policy's latest approved endorsement when it is not this one. */
  laterApproved?: LaterApproved;
  /** Approved only: no later endorsement of the policy was approved. */
  isLatestApproved?: boolean;
  events: EndorsementEvent[];
}

/**
 * What another open endorsement is doing: CHANGE_FIELD (field, with the member or nominee when the section repeats),
 * REMOVE_ITEM (the member or nominee, no field) or CHANGE_PROPOSER (the owner: no section, no field).
 */
export interface FormLock {
  action: LineAction;
  sectionCode?: string;
  fieldKey?: string;
  insuredItemId?: string;
  nomineeId?: string;
  endorsementId?: string;
  reason?: string;
}

export interface SectionRule {
  code: string;
  canAdd: boolean;
  canRemove: boolean;
}

/** `GET /policies/{id}/endorsement-form`. */
export interface EndorsementFormView {
  policyId: string;
  form: FormDefinition;
  sections: SectionRule[];
  locks: FormLock[];
}

export interface PaymentNowInput {
  paid: boolean;
  paymentModeCode?: string;
  paidOn?: string;
  reference?: string;
  chequeNumber?: string;
  chequeDatedOn?: string;
  bankName?: string;
}

/** The single point of contact of a new company owner: a new person. */
export interface SpocInput {
  type?: 'PERSON';
  firstName?: string;
  lastName?: string;
  mobile?: string;
  email?: string;
  pan?: string;
  [other: string]: unknown;
}

export interface NewProposerInput {
  type: 'PERSON' | 'ORGANISATION';
  firstName?: string;
  middleName?: string;
  lastName?: string;
  spoc?: SpocInput;
  [other: string]: unknown;
  legalName?: string;
  mobile?: string;
  email?: string;
  pan?: string;
}

/** Body of `POST /policies/{id}/endorsements` (the DETAILS card) and of `PATCH /endorsements/{id}`. */
export interface CardChange {
  version?: number;
  card?: EndorsementCard;
  reasonIds?: string[];
  otherText?: string;
  remark?: string;
  premiumChange?: PremiumChange;
  sectionCode?: string;
  values?: Record<string, unknown>;
  items?: { id: string; values: Record<string, unknown> }[];
  add?: { ref: string; values: Record<string, unknown> }[];
  remove?: string[];
  /** EMPLOYEE_SUMMARY (group health): lives added and deleted; the server computes the counts from them. */
  lives?: { employeesAdded: number; employeesDeleted: number; dependantsAdded: number; dependantsDeleted: number };
  newProposerPartyId?: string;
  newProposer?: NewProposerInput;
  rcTransferOn?: string;
  netPremium?: number;
  taxAmount?: number;
  grossPremium?: number;
  premiumApplication?: PremiumApplication;
  newInstalmentAmount?: number;
  newInstalmentFrom?: string;
  paymentNow?: PaymentNowInput;
  documents?: { reasonDocumentId?: string; documentId: string }[];
  letterDocumentId?: string | null;
}

export interface DecisionBody {
  decision: 'APPROVED' | 'REJECTED';
  version: number;
  policyVersion: number;
  rejectionReason?: string;
  endorsementNumber?: string;
  effectiveOn?: string;
  issuedOn?: string;
  letterDocumentId?: string;
}

export interface AssigneeOption {
  id: string;
  fullName: string;
}

/** What `GET /policies/{id}` adds for endorsements. */
export interface PolicyEndorsements {
  approvedCount: number;
  open: {
    id: string;
    reasons: string[];
    status: EndorsementStatus;
    assigneeUserId?: string;
    assigneeName?: string;
    /** The caller may work it. */
    editable: boolean;
    raisedAt?: string;
    raisedBy?: string;
  }[];
}

/** One changed value the customer's profile does not have yet (`GET /endorsements/{id}/follow-ups` → `profile`). */
export interface FollowUpProfileLine {
  lineId: string;
  partyId: string;
  partyName?: string;
  sectionCode?: string;
  fieldKey?: string;
  fieldLabel?: string;
  /** The member or nominee the value belongs to; absent for the proposer. */
  itemTitle?: string;
  oldValue?: unknown;
  /** A PAN arrives masked. */
  newValue?: unknown;
}

export interface FollowUpSiblingLine {
  lineId: string;
  fieldKey?: string;
  fieldLabel?: string;
  oldValue?: unknown;
  newValue?: unknown;
}

/** Another active policy of the customer that still holds the old value. */
export interface FollowUpSibling {
  policyId: string;
  policyNumber?: string;
  lob?: Lob;
  lobLabel?: string;
  insurerName?: string;
  lines: FollowUpSiblingLine[];
}

/** What is left to do after an approval (D2). */
export interface FollowUps {
  endorsementId: string;
  canUpdateProfile: boolean;
  canRaise: boolean;
  profile: FollowUpProfileLine[];
  siblings: FollowUpSibling[];
  /** More matching policies exist than were checked. */
  siblingsCapped: boolean;
}

export interface FollowUpRefusal {
  lineId?: string;
  policyId?: string;
  policyNumber?: string;
  code?: string;
  message?: string;
}

/** Answer of `POST .../follow-ups/profile`. */
export interface ProfileDone {
  applied: string[];
  refused: FollowUpRefusal[];
  pending: FollowUps;
}

/** Answer of `POST .../follow-ups/sibling-drafts`. */
export interface SiblingDrafts {
  created: { policyId: string; policyNumber?: string; endorsementId: string }[];
  refused: FollowUpRefusal[];
  pending: FollowUps;
}
