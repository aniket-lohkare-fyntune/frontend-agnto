/** Pure rules of the endorsement screens: labels, queue filters, premium sums, problems and request bodies. Types only are imported, so tests run it as is. */
import type {
  CardChange, DecisionBody, DocumentSlot, EndorsementFilters, EndorsementStatus, EndorsementTab, EndorsementTransfer, EndorsementView, FormLock,
  NewProposerInput, PremiumChange,
} from './types';

export const STATUS_LABEL: Record<EndorsementStatus, string> = {
  DRAFT: 'Draft',
  WITH_INSURER: 'With insurer',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  WITHDRAWN: 'Withdrawn',
};

export const STATUS_TONE: Record<EndorsementStatus, 'neutral' | 'brand' | 'success' | 'danger' | 'warn'> = {
  DRAFT: 'warn',
  WITH_INSURER: 'brand',
  APPROVED: 'success',
  REJECTED: 'danger',
  WITHDRAWN: 'neutral',
};

export const PREMIUM_CHANGE_LABEL: Record<PremiumChange, string> = { NONE: 'No premium change', EXTRA: 'Extra premium', REFUND: 'Refund' };

export const isOpen = (s: EndorsementStatus) => s === 'DRAFT' || s === 'WITH_INSURER';

/** The aged threshold the server flags with `aged`; the tag is red from this many days. */
export const AGED_DAYS = 30;

const dmy = (iso?: string) => (iso ? new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`)) : '');

export const numberText = (r: { endorsementNumber?: string }) => r.endorsementNumber ?? 'Not entered yet';

export function ageingText(days?: number | null): string | undefined {
  if (days == null) return undefined;
  return days === 0 ? 'Opened today' : `${days} ${days === 1 ? 'day' : 'days'} open`;
}

/** "Other: text" is already how the API names a typed reason. */
export const reasonsText = (reasons: string[]) => reasons.join(', ');

/* ---- queue filters in the URL ---- */

export const TABS: { value: EndorsementTab; label: string }[] = [
  { value: 'mine', label: 'Mine' },
  { value: 'unassigned', label: 'Unassigned' },
  { value: 'all', label: 'All' },
];

/** Where a raiser with nothing in Mine lands instead, in order. */
export const LANDING_FALLBACKS: EndorsementTab[] = ['unassigned', 'all'];

type StatusChip = { value: string | undefined; label: string };

/** The Status row on the list page. */
export const STATUS_TABS: StatusChip[] = [
  { value: undefined, label: 'All' },
  { value: 'OPEN', label: 'In progress' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'WITHDRAWN', label: 'Withdrawn' },
];

/** Statuses the row has no tab for: the two open ones, and CLOSED from older links. */
const OTHER_STATUSES: StatusChip[] = [
  { value: 'DRAFT', label: 'Draft' },
  { value: 'WITH_INSURER', label: 'With insurer' },
  { value: 'CLOSED', label: 'Closed' },
];

/** The More filters sheet: the tabs, with In progress split into its two statuses. */
export const STATUS_CHIPS: StatusChip[] = [
  ...STATUS_TABS.slice(0, 2), OTHER_STATUSES[0], OTHER_STATUSES[1], ...STATUS_TABS.slice(2),
];

/** The page's tabs, plus a chip for the status in force when it has no tab, so it still shows as selected. */
export function statusTabs(current: string | undefined): StatusChip[] {
  if (STATUS_TABS.some((t) => t.value === current)) return STATUS_TABS;
  return [...STATUS_TABS, OTHER_STATUSES.find((o) => o.value === current) ?? { value: current, label: current ?? '' }];
}

/** Search needs at least this many characters; shorter text is not sent. */
export const MIN_SEARCH = 3;

export function parseFilters(params: URLSearchParams, defaultTab: EndorsementTab = 'all'): EndorsementFilters {
  const tab = params.get('tab');
  const q = (params.get('q') ?? '').trim();
  return {
    tab: tab === 'mine' || tab === 'unassigned' || tab === 'all' ? tab : defaultTab,
    // Without a status the queue shows the open work.
    status: params.has('status') ? params.get('status') || undefined : 'OPEN',
    lob: (params.get('lob') as EndorsementFilters['lob']) || undefined,
    aged: params.get('aged') === 'true' || undefined,
    q: q || undefined,
  };
}

/** The URL for a set of filters; defaults (the open status, the default tab) are left out. */
export function filtersToParams(f: EndorsementFilters, defaultTab: EndorsementTab = 'all'): URLSearchParams {
  const p = new URLSearchParams();
  if (f.tab !== defaultTab) p.set('tab', f.tab);
  if (f.status !== 'OPEN') p.set('status', f.status ?? '');
  if (f.lob) p.set('lob', f.lob);
  if (f.aged) p.set('aged', 'true');
  if (f.q) p.set('q', f.q);
  return p;
}

/** The `GET /endorsements` query. A search under three characters is not sent. */
export function listQuery(f: EndorsementFilters): Record<string, string | boolean | undefined> {
  return {
    assignee: f.tab === 'all' ? undefined : f.tab === 'mine' ? 'me' : f.tab,
    status: f.status,
    lob: f.lob,
    aged: f.aged ? true : undefined,
    q: f.q && f.q.trim().length >= MIN_SEARCH ? f.q.trim() : undefined,
  };
}

export function filterCount(f: EndorsementFilters): number {
  return (f.status !== 'OPEN' ? 1 : 0) + (f.lob ? 1 : 0) + (f.aged ? 1 : 0);
}

/* ---- premium ---- */

/** Rupees text to whole paise; blank or not a number is undefined. No floating point arithmetic on money. */
export function toPaise(text: string | number | null | undefined): number | undefined {
  if (text == null || text === '') return undefined;
  const s = String(text).replace(/,/g, '').trim();
  if (!/^-?\d+(\.\d{0,2})?$/.test(s)) return undefined;
  const [whole, frac = ''] = s.replace('-', '').split('.');
  const paise = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  return s.startsWith('-') ? -paise : paise;
}

/** Whole paise as a rupees text (`1180.00`). */
export const rupeesText = (paise: number) => `${paise < 0 ? '-' : ''}${Math.floor(Math.abs(paise) / 100)}.${String(Math.abs(paise) % 100).padStart(2, '0')}`;

/** Gross = net + tax; undefined while either is missing. */
export function autoGross(net: string, tax: string): string | undefined {
  const n = toPaise(net);
  if (n === undefined) return undefined;
  const t = toPaise(tax || '0');
  return t === undefined ? undefined : rupeesText(n + t);
}

/** Gross may differ from net + tax by up to ₹1 (rounding on the letter). */
export const grossMatches = (net: string, tax: string, gross: string): boolean => {
  const n = toPaise(net);
  const t = toPaise(tax || '0');
  const g = toPaise(gross);
  return n === undefined || t === undefined || g === undefined || Math.abs(n + t - g) <= 100;
};

export interface PremiumValues {
  net: string;
  tax: string;
  gross: string;
  application: 'ONE_TIME' | 'NEW_INSTALMENT';
  instalment: string;
  instalmentFrom: string;
  paid: boolean;
  modeCode: string;
  paidOn: string;
  reference: string;
  chequeNumber: string;
  chequeDatedOn: string;
  bankName: string;
}

/** Messages of plan 13 for the premium card, by field. `instrument` = the chosen mode needs a cheque or draft; `life` = the one-time / new installment choice applies. */
export function premiumProblems(v: PremiumValues, o: { change: PremiumChange | undefined; life: boolean; instrument: boolean }): Record<string, string> {
  const out: Record<string, string> = {};
  if (o.change !== 'EXTRA' && o.change !== 'REFUND') return out;
  const newInstalment = o.life && o.change === 'EXTRA' && v.application === 'NEW_INSTALMENT';
  const net = toPaise(v.net);
  if (net === undefined) out.netPremium = "Please enter the premium from the insurer's letter.";
  else if (net < 0) out.netPremium = 'Amount cannot be negative.';
  const tax = toPaise(v.tax || '0');
  if (v.tax && tax === undefined) out.taxAmount = 'Enter a valid amount.';
  else if (tax !== undefined && tax < 0) out.taxAmount = 'Amount cannot be negative.';
  if (!out.netPremium && !out.taxAmount) {
    const gross = toPaise(v.gross);
    if (gross === undefined || gross <= 0) out.grossPremium = 'Premium must be more than zero.';
    else if (!grossMatches(v.net, v.tax, v.gross)) out.grossPremium = 'Gross premium must be net premium plus tax (within ₹1).';
  }
  if (newInstalment) {
    const amount = toPaise(v.instalment);
    if (amount === undefined) out.newInstalmentAmount = 'Please enter the new installment amount.';
    else if (amount <= 0) out.newInstalmentAmount = 'Premium must be more than zero.';
    if (!v.instalmentFrom) out.newInstalmentFrom = 'Please enter the date the new installment starts.';
  }
  if (o.change === 'EXTRA' && v.paid) {
    if (!v.modeCode) out['paymentNow.paymentModeCode'] = 'Choose how the customer paid.';
    if (!v.paidOn) out['paymentNow.paidOn'] = 'Enter the date the customer paid.';
    if (o.instrument) {
      if (!v.chequeNumber.trim()) out['paymentNow.chequeNumber'] = 'Enter the cheque or draft number';
      if (!v.chequeDatedOn) out['paymentNow.chequeDatedOn'] = 'Enter the date on the cheque or draft';
      if (!v.bankName.trim()) out['paymentNow.bankName'] = 'Enter the bank of the cheque or draft';
    }
  }
  return out;
}

const money = (t: string) => Number(t.replace(/,/g, ''));

/** The PREMIUM card body. A refund carries amounts only (no payment, no installment). */
export function premiumCard(version: number, v: PremiumValues, change: PremiumChange | undefined, life: boolean): CardChange {
  const body: CardChange = { version, card: 'PREMIUM', netPremium: money(v.net), taxAmount: v.tax ? money(v.tax) : 0, grossPremium: money(v.gross) };
  if (change !== 'EXTRA') return body;
  if (life) {
    body.premiumApplication = v.application;
    if (v.application === 'NEW_INSTALMENT') {
      body.newInstalmentAmount = money(v.instalment);
      body.newInstalmentFrom = v.instalmentFrom;
    }
  }
  body.paymentNow = v.paid
    ? {
        paid: true,
        paymentModeCode: v.modeCode,
        paidOn: v.paidOn,
        ...(v.reference.trim() ? { reference: v.reference.trim() } : {}),
        ...(v.chequeNumber.trim() ? { chequeNumber: v.chequeNumber.trim() } : {}),
        ...(v.chequeDatedOn ? { chequeDatedOn: v.chequeDatedOn } : {}),
        ...(v.bankName.trim() ? { bankName: v.bankName.trim() } : {}),
      }
    : { paid: false };
  return body;
}

export const emptyPremium = (): PremiumValues => ({
  net: '', tax: '', gross: '', application: 'ONE_TIME', instalment: '', instalmentFrom: '', paid: false, modeCode: '', paidOn: '', reference: '',
  chequeNumber: '', chequeDatedOn: '', bankName: '',
});

const str = (n?: number | null) => (n == null ? '' : String(n));

/** The card's values from the saved endorsement. */
export function premiumFromView(e: Pick<EndorsementView, 'premium' | 'premiumApplication'>): PremiumValues {
  const p = e.premium;
  const now = p?.paymentNow;
  return {
    ...emptyPremium(),
    net: str(p?.netPremium), tax: str(p?.taxAmount), gross: str(p?.grossPremium),
    application: e.premiumApplication ?? 'ONE_TIME',
    instalment: str(p?.newInstalmentAmount), instalmentFrom: p?.newInstalmentFrom ?? '',
    paid: now?.paid === true, modeCode: now?.paymentModeCode ?? '', paidOn: now?.paidOn ?? '', reference: now?.reference ?? '',
    chequeNumber: now?.chequeNumber ?? '', chequeDatedOn: now?.chequeDatedOn ?? '', bankName: now?.bankName ?? '',
  };
}

/* ---- documents ---- */

export const DOCUMENT_ACCEPT = 'application/pdf,image/jpeg,image/png';
export const DOCUMENT_MAX_BYTES = 5 * 1024 * 1024;
export const DOCUMENT_TOO_BIG = 'That file is larger than 5 MB.';
export const DOCUMENT_WRONG_TYPE = 'Choose a PDF, JPG or PNG file.';

/** Why a picked file is refused before it is uploaded, or undefined. */
export function documentProblem(file: { size: number; type: string; name: string }): string | undefined {
  const ok = /\.(pdf|jpe?g|png)$/i.test(file.name) || ['application/pdf', 'image/jpeg', 'image/png'].includes(file.type);
  if (!ok) return DOCUMENT_WRONG_TYPE;
  return file.size > DOCUMENT_MAX_BYTES ? DOCUMENT_TOO_BIG : undefined;
}

/** The DOCUMENTS card body: slot files (by one of their reason documents), supporting files and the letter. */
export function documentsCard(
  version: number,
  slots: { reasonDocumentIds: string[]; documentId?: string }[],
  supporting: string[],
  letterDocumentId: string | undefined,
): CardChange {
  return {
    version,
    card: 'DOCUMENTS',
    documents: [
      ...slots.filter((s) => s.documentId).map((s) => ({ reasonDocumentId: s.reasonDocumentIds[0], documentId: s.documentId as string })),
      ...supporting.map((documentId) => ({ documentId })),
    ],
    letterDocumentId: letterDocumentId ?? null,
  };
}

/* ---- requests ---- */

export interface DecisionForm {
  decision: 'APPROVED' | 'REJECTED';
  endorsementNumber?: string;
  effectiveOn?: string;
  issuedOn?: string;
  letterDocumentId?: string;
  rejectionReason?: string;
}

/** Both versions ride on every decision: the endorsement's and the policy's. */
export function decisionBody(e: Pick<EndorsementView, 'version' | 'policy'>, f: DecisionForm): DecisionBody {
  if (f.decision === 'REJECTED')
    return { decision: 'REJECTED', version: e.version, policyVersion: e.policy.version, rejectionReason: (f.rejectionReason ?? '').trim() };
  return {
    decision: 'APPROVED',
    version: e.version,
    policyVersion: e.policy.version,
    endorsementNumber: (f.endorsementNumber ?? '').trim(),
    effectiveOn: f.effectiveOn,
    issuedOn: f.issuedOn,
    ...(f.letterDocumentId ? { letterDocumentId: f.letterDocumentId } : {}),
  };
}

/** Client checks of the status card before a decision is sent (the server checks again). */
export function decisionProblems(f: DecisionForm, e: Pick<EndorsementView, 'policy' | 'documents'>): Record<string, string> {
  const out: Record<string, string> = {};
  if (f.decision === 'REJECTED') {
    if (!(f.rejectionReason ?? '').trim()) out.rejectionReason = 'Please enter the reason given by the insurer.';
    return out;
  }
  if (!(f.endorsementNumber ?? '').trim()) out.endorsementNumber = "Please enter the endorsement number from the insurer's letter.";
  const { coverStartsOn: start, coverEndsOn: end } = e.policy;
  if (!f.effectiveOn) out.effectiveOn = start && end ? `The effective date must be between ${dmy(start)} and ${dmy(end)}.` : 'Please enter the effective date.';
  else if ((start && f.effectiveOn < start) || (end && f.effectiveOn > end)) out.effectiveOn = `The effective date must be between ${dmy(start)} and ${dmy(end)}.`;
  if (!f.issuedOn) out.issuedOn = 'Please enter the date the insurer issued it.';
  if (!f.letterDocumentId && !e.documents.letterDocumentId) out.letter = 'Please upload the endorsement letter.';
  return out;
}

/**
 * One Idempotency-Key per distinct decision body: a retry of the same body (a lost answer) repeats the key and gets the
 * first result, a changed body gets a new one.
 */
export function idempotencyFor(prev: { key: string; body: string } | undefined, body: unknown, fresh: () => string): { key: string; body: string } {
  const text = JSON.stringify(body);
  return prev && prev.body === text ? prev : { key: fresh(), body: text };
}

/** The request of a decision, as the hook sends it. */
export function decideRequest(id: string, body: DecisionBody, key: string) {
  return { path: `/endorsements/${id}/decide`, init: { method: 'POST' as const, body, headers: { 'Idempotency-Key': key } } };
}

/* ---- problems ---- */

/** What a failed save needs shown; structural so the model needs no import of the API client. */
export interface ProblemLike {
  status: number;
  code?: string;
  message: string;
  errors: { field: string; message: string }[];
  body?: Record<string, unknown>;
}

/** The body of a stale-version 409: the endorsement's version now, the policy's (a decision only) and the endorsement itself. */
export interface Conflict {
  currentVersion?: number;
  currentPolicyVersion?: number;
  endorsement?: EndorsementView;
}

export interface CardProblem {
  /** Field messages by server field name (`netPremium`, `paymentNow.paidOn`, `VEHICLE.engine_number`, `NOMINEE[<id>].share`, …). */
  fields: Record<string, string>;
  /** Shown in the card footer. */
  summary: string;
  /** The server's own message (it can name the insurer, the document, …). */
  message: string;
  /** The problem's code, when the server gave one. */
  code?: string;
  /** The version is stale: the endorsement was reloaded from `conflict`. */
  stale: boolean;
  conflict?: Conflict;
  /** A new owner who is already a customer: the matches to pick from. */
  matches?: { partyId?: string | null; name?: string | null; matchedOn?: string[] }[];
}

/** Said once a stale version has been answered with the fresh endorsement. */
export const CONFLICT_MESSAGE = 'Someone else changed this endorsement; it has been reloaded';
export const CONFLICT_RETRY = `${CONFLICT_MESSAGE}. Check it and try again.`;

const FRIENDLY: Record<string, string> = {
  ENDORSEMENT_LOCKED: 'This endorsement is closed, so it can no longer be changed.',
  NOT_ENDORSEMENT_EDITOR: 'Only the person it is assigned to, or someone who can assign endorsements, can change it.',
  FIELD_LOCKED_BY_ENDORSEMENT: 'Another open endorsement is already changing this detail.',
  CONCURRENT_MODIFICATION: CONFLICT_RETRY,
  NO_CHANGE: 'No detail has changed yet. Change at least one detail from the insurer’s letter.',
  DOCUMENT_REQUIRED: 'Please upload the missing documents.',
  EFFECTIVE_DATE_OUTSIDE_PERIOD: 'The effective date is outside the policy period.',
  ENDORSEMENT_NUMBER_TAKEN: 'This endorsement number is already saved on another endorsement of this insurer.',
  LIVES_CHANGED: 'The lives counts changed since this was saved; enter the lives again.',
  LAST_MEMBER: 'The last one cannot be removed: at least one person or location must stay on the policy.',
  ITEM_CHANGE_NOT_ALLOWED: 'This person is already covered in the policy, or this cover does not allow adding or removing them.',
  SERVICING_REQUEST_OPEN: 'This policy has an open cancellation request.',
  POLICY_NOT_ENDORSABLE: 'Endorsements can be raised only on issued policies.',
};

/** The stale-version answer (409 CONCURRENT_MODIFICATION) as its parts; undefined for any other problem. */
export function conflictOf(p: Pick<ProblemLike, 'code' | 'body'>): Conflict | undefined {
  if (p.code !== 'CONCURRENT_MODIFICATION') return undefined;
  const b = p.body ?? {};
  const num = (v: unknown) => (typeof v === 'number' ? v : undefined);
  const endorsement = b.endorsement && typeof b.endorsement === 'object' ? (b.endorsement as EndorsementView) : undefined;
  return { currentVersion: num(b.currentVersion) ?? endorsement?.version, currentPolicyVersion: num(b.currentPolicyVersion), endorsement };
}

/** The version a row-level sheet (assign, withdraw, send) retries with after a stale answer; the old one when the body has none. */
export const versionAfter = (p: Pick<ProblemLike, 'code' | 'body'>, old: number): number => conflictOf(p)?.currentVersion ?? old;

/** Reads a failed card save, decide, send or withdraw into field messages, a footer summary and the flags the screen reacts to. */
export function cardProblem(p: ProblemLike): CardProblem {
  const fields: Record<string, string> = {};
  for (const e of p.errors) fields[e.field] ??= e.message;
  const count = Object.keys(fields).length;
  const raw = p.body?.matches;
  const conflict = conflictOf(p);
  const summary = conflict
    ? CONFLICT_RETRY
    : count
      ? `${count} ${count === 1 ? 'field needs' : 'fields need'} fixing.`
      : (p.code && FRIENDLY[p.code]) || p.message;
  return {
    fields,
    summary,
    message: p.message,
    code: p.code,
    stale: !!conflict,
    conflict,
    matches: Array.isArray(raw) ? (raw as CardProblem['matches']) : undefined,
  };
}

/* ---- error paths of the section cards ---- */

/** A server section path taken apart: `CODE`, `CODE.key`, `CODE[<id>]`, `CODE[<id>].key`, `CODE[ref:<ref>].key`. */
export interface SectionPath {
  code: string;
  /** A stored item's id, or `ref:<ref>` for one this endorsement is adding. */
  item?: string;
  key?: string;
}

export function parseSectionPath(field: string): SectionPath | undefined {
  const m = /^([A-Za-z][A-Za-z0-9_]*)(?:\[((?:ref:)?[A-Za-z0-9_-]+)\])?(?:\.([A-Za-z0-9_]+))?$/.exec(field);
  return m ? { code: m[1], item: m[2], key: m[3] } : undefined;
}

/** What the server said about one section, placed on the form: field paths, whole-section messages and messages by item (form item id). */
export interface SectionProblems {
  /** By the form's own path (`CODE.values.key`, `CODE.items.<n>.values.key`). */
  fields: Record<string, string>;
  /** The whole section: the bare code, or an item the form no longer holds. */
  section: string[];
  /** An item as a whole (`CODE[<id>]`), by the form's item id (`new:<ref>` for an added one). */
  items: Record<string, string[]>;
}

/** Section codes are matched exactly (`CODE`, `CODE.`, `CODE[`), never by prefix: `NOMINEE` is not `NOMINEE_APPOINTEE`. */
export function sectionProblems(fields: Record<string, string>, code: string, items: { id?: string }[]): SectionProblems {
  const out: SectionProblems = { fields: {}, section: [], items: {} };
  for (const [field, message] of Object.entries(fields)) {
    const p = parseSectionPath(field);
    if (!p || p.code !== code) continue;
    if (p.item === undefined) {
      if (p.key) out.fields[`${code}.values.${p.key}`] = message;
      else out.section.push(message);
      continue;
    }
    const id = p.item.startsWith('ref:') ? draftId(p.item.slice(4)) : p.item;
    const at = items.findIndex((i) => i.id === id);
    if (at < 0) out.section.push(message);
    else if (p.key) out.fields[`${code}.items.${at}.values.${p.key}`] = message;
    else (out.items[id] ??= []).push(message);
  }
  return out;
}

/* ---- locks of other open endorsements ---- */

const lockItemId = (k: FormLock) => k.insuredItemId ?? k.nomineeId;

/** A member or nominee another open endorsement is removing: no change may touch it meanwhile. */
export function itemLock(locks: FormLock[], section: string, itemId?: string): FormLock | undefined {
  if (!itemId) return undefined;
  return locks.find((k) => k.action === 'REMOVE_ITEM' && (!k.sectionCode || k.sectionCode === section) && lockItemId(k) === itemId);
}

/** Any lock that names the item (a removal, or a change of one of its fields): it cannot be removed meanwhile. */
export const lockOnItem = (locks: FormLock[], itemId?: string): FormLock | undefined => (itemId ? locks.find((k) => lockItemId(k) === itemId) : undefined);

/**
 * A field another open endorsement is changing (on the item when the section repeats), or its whole item being removed.
 * Without an item id (a single section) the item of the lock does not matter.
 */
export function fieldLock(locks: FormLock[], section: string, key: string, itemId?: string): FormLock | undefined {
  return (
    locks.find((k) => k.action === 'CHANGE_FIELD' && k.sectionCode === section && k.fieldKey === key && (itemId === undefined || !lockItemId(k) || lockItemId(k) === itemId)) ??
    itemLock(locks, section, itemId)
  );
}

/** The lock a form row shows: none for an item this endorsement is adding (other members' locks are not its own). */
export function rowLock(locks: FormLock[], section: string, key: string, row: { repeatable: boolean; itemId?: string; isNew?: boolean }): FormLock | undefined {
  return row.isNew ? undefined : fieldLock(locks, section, key, row.repeatable ? row.itemId : undefined);
}

/** Another open endorsement is changing the owner: the transfer card is closed. */
export const transferLock = (locks: FormLock[]): FormLock | undefined => locks.find((k) => k.action === 'CHANGE_PROPOSER');

/* ---- documents ---- */

/** The server's slug of a document slot without reason documents: lower case, runs of other characters as one dash. */
export const slugOf = (name: string) => name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');

export interface DocumentProblems {
  /** On the letter field. */
  letter?: string;
  /** On a slot, by slot name. */
  slots: Record<string, string>;
  /** Named no slot we know. */
  other: string[];
}

/** DOCUMENT_REQUIRED entries: `letterDocumentId`, `documents.<reasonDocumentId>` or `documents.<slot-slug>`. */
export function documentProblems(fields: Record<string, string>, slots: Pick<DocumentSlot, 'name' | 'reasonDocumentIds'>[]): DocumentProblems {
  const out: DocumentProblems = { slots: {}, other: [] };
  for (const [field, message] of Object.entries(fields)) {
    if (field === 'letterDocumentId') out.letter = message;
    else if (field.startsWith('documents.')) {
      const key = field.slice('documents.'.length).toLowerCase();
      const slot = slots.find((s) => (s.reasonDocumentIds ?? []).some((id) => id.toLowerCase() === key) || slugOf(s.name) === key);
      if (slot) out.slots[slot.name] ??= message;
      else out.other.push(message);
    }
  }
  return out;
}

/* ---- who owns a server field ---- */

/** The fields the status card renders itself. */
export const STATUS_FIELDS: ReadonlySet<string> = new Set([
  'endorsementNumber', 'effectiveOn', 'issuedOn', 'letter', 'letterDocumentId', 'rejectionReason', 'withInsurerOn', 'note', 'status', 'documents',
]);

/** The card (by its handle id) that shows a server field: `details`, `section-<CODE>`, `transfer`, `premium` or `documents`. */
export function owningCard(field: string): string | undefined {
  if (['reasonIds', 'otherText', 'remark', 'premiumChange'].includes(field)) return 'details';
  if (['netPremium', 'taxAmount', 'grossPremium', 'premiumApplication', 'newInstalmentAmount', 'newInstalmentFrom'].includes(field) || field.startsWith('paymentNow')) return 'premium';
  if (field === 'rcTransferOn' || field.startsWith('newProposer')) return 'transfer';
  if (field === 'letterDocumentId' || field.startsWith('documents.')) return 'documents';
  const p = parseSectionPath(field);
  return p && /^[A-Z][A-Z0-9_]*$/.test(p.code) ? `section-${p.code}` : undefined;
}

/**
 * A failed decision's field errors: those the status card renders stay with it, the rest go to the card that owns each field
 * and into the banner (so one with no owner, like NO_CHANGE, is still said).
 */
export function splitDecisionErrors(fields: Record<string, string>): { own: Record<string, string>; byCard: Record<string, Record<string, string>>; messages: string[] } {
  const out = { own: {} as Record<string, string>, byCard: {} as Record<string, Record<string, string>>, messages: [] as string[] };
  for (const [field, message] of Object.entries(fields)) {
    if (STATUS_FIELDS.has(field)) out.own[field] = message;
    else {
      const card = owningCard(field);
      if (card) (out.byCard[card] ??= {})[field] = message;
      if (!field.startsWith('documents.') && !out.messages.includes(message)) out.messages.push(message);
    }
  }
  return out;
}

/* ---- steps of the form ---- */

/** The form's steps in order; Changes and Transfer appear only when the form has them. */
export type StepKey = 'details' | 'changes' | 'transfer' | 'premium' | 'documents' | 'status';

/**
 * The step a draft opens on when the URL names none: the first one still missing something the approval needs (reasons
 * and premium change, a changed line, the premium amounts when the letter changes premium, the letter and mandatory
 * documents), else Status. Transfer is optional, so it never holds the form back.
 */
export function firstOpenStep(view: Pick<EndorsementView, 'reasons' | 'premiumChange' | 'lines' | 'premium' | 'documents'>, steps: StepKey[]): StepKey {
  const open: Record<StepKey, boolean> = {
    details: !view.reasons.length || !view.premiumChange,
    changes: !view.lines.length,
    transfer: false,
    premium: !!view.premiumChange && view.premiumChange !== 'NONE' && view.premium?.grossPremium == null,
    documents: !view.documents.letterDocumentId || view.documents.slots.some((s) => s.mandatory && !s.attached),
    status: false,
  };
  return steps.find((s) => open[s]) ?? steps[steps.length - 1];
}

/** The step a `?step=` value names, when the form has it. */
export const stepFromParam = (value: string | null, steps: StepKey[]): StepKey | undefined =>
  steps.find((s) => s === value);

/**
 * The sections the chosen reasons point to, or undefined to show every section: "Other" is chosen, or no chosen reason
 * points anywhere. Reasons point to sections, never to single fields.
 */
export function reasonSections(reasons: { id?: string; suggestedSections?: string[] }[], chosenIds: Iterable<string>, otherChosen: boolean): Set<string> | undefined {
  if (otherChosen) return undefined;
  const ids = new Set(chosenIds);
  const codes = new Set(reasons.filter((r) => r.id && ids.has(r.id)).flatMap((r) => r.suggestedSections ?? []));
  return codes.size ? codes : undefined;
}

/* ---- conflicts and cards ---- */

/** The cards in the order "Save & Proceed" saves them: Details, the sections in the form's order, Transfer, Premium, Documents. */
export function cardOrder(ids: string[], sectionCodes: string[]): string[] {
  const rank = (id: string) => {
    if (id === 'details') return 0;
    if (id.startsWith('section-')) {
      const at = sectionCodes.indexOf(id.slice('section-'.length));
      return 100 + (at < 0 ? sectionCodes.length : at);
    }
    return { transfer: 1000, premium: 1001, documents: 1002 }[id] ?? 2000;
  };
  return ids.map((id, i) => ({ id, i })).sort((a, b) => rank(a.id) - rank(b.id) || a.i - b.i).map((x) => x.id);
}

/* ---- refs of added items ---- */

/** A draft item's ref: 1 to 60 letters, digits, `-` or `_`, unique across the whole endorsement. */
export const REF_PATTERN = /^[A-Za-z0-9_-]{1,60}$/;
const REF_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
const strongRandom = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;

/** A short ref (`r` and eight characters) not among `taken` (every ref of every section, saved or still a draft). */
export function newRef(taken: Iterable<string> = [], random: () => number = strongRandom): string {
  const used = new Set(taken);
  for (let attempt = 0; attempt < 20; attempt++) {
    let ref = 'r';
    for (let i = 0; i < 8; i++) ref += REF_ALPHABET[Math.floor(random() * REF_ALPHABET.length)];
    if (!used.has(ref)) return ref;
  }
  let n = used.size;
  while (used.has(`r${n.toString(36)}`)) n++;
  return `r${n.toString(36)}`;
}

/** A list row's "Endorse": the policy sheet opens over the same list, keeping its search and filters. */
export function endorseHref(policyId: string, search = ''): string {
  const p = new URLSearchParams(search);
  p.set('do', 'endorse');
  return `/policies/${policyId}?${p.toString()}`;
}

/* ---- the transfer card ---- */

export interface SpocState { firstName: string; lastName: string; mobile: string; email: string; pan: string; extra: Record<string, unknown> }

export interface Owner {
  mode: 'none' | 'existing' | 'new';
  party?: { id: string; name: string };
  person: {
    type: 'PERSON' | 'ORGANISATION'; firstName: string; lastName: string; legalName: string; mobile: string; email: string; pan: string;
    /** Saved details the card has no field for (middle name, date of birth, GSTIN, …): sent back unchanged. */
    extra: Record<string, unknown>;
    /** A company's point of contact. */
    spoc: SpocState;
  };
  rcTransferOn: string;
}

export const blankSpoc = (): SpocState => ({ firstName: '', lastName: '', mobile: '', email: '', pan: '', extra: {} });
export const blankPerson = (): Owner['person'] => ({ type: 'PERSON', firstName: '', lastName: '', legalName: '', mobile: '', email: '', pan: '', extra: {}, spoc: blankSpoc() });

const HANDLED = ['type', 'firstName', 'lastName', 'legalName', 'mobile', 'email', 'pan', 'spoc'];
const SPOC_HANDLED = ['type', 'firstName', 'lastName', 'mobile', 'email', 'pan'];
const rest = (o: Record<string, unknown>, handled: string[]) => Object.fromEntries(Object.entries(o).filter(([k]) => !handled.includes(k)));
const txt = (v: unknown) => (typeof v === 'string' ? v : '');

/** The card's state from the saved transfer (mode and, for a new owner, the typed details with the PAN masked). */
export function ownerOf(t?: EndorsementTransfer): Owner {
  const rcTransferOn = t?.rcTransferOn ?? '';
  const mode = t?.mode ?? (t?.newProposerPartyId ? 'EXISTING' : 'NONE');
  if (mode === 'EXISTING' && t?.newProposerPartyId)
    return { mode: 'existing', party: { id: t.newProposerPartyId, name: t.newProposerName ?? 'Selected customer' }, person: blankPerson(), rcTransferOn };
  if (mode === 'NEW') {
    const n = (t?.newProposer ?? {}) as Record<string, unknown>;
    const sp = (n.spoc && typeof n.spoc === 'object' ? n.spoc : {}) as Record<string, unknown>;
    return {
      mode: 'new',
      person: {
        type: n.type === 'ORGANISATION' ? 'ORGANISATION' : 'PERSON',
        firstName: txt(n.firstName), lastName: txt(n.lastName), legalName: txt(n.legalName),
        mobile: txt(n.mobile), email: txt(n.email), pan: txt(n.pan),
        extra: rest(n, HANDLED),
        spoc: { firstName: txt(sp.firstName), lastName: txt(sp.lastName), mobile: txt(sp.mobile), email: txt(sp.email), pan: txt(sp.pan), extra: rest(sp, SPOC_HANDLED) },
      },
      rcTransferOn,
    };
  }
  return { mode: 'none', person: blankPerson(), rcTransferOn };
}

/** The new owner's details as sent. A masked PAN as saved goes back as it is (the server keeps the sealed one), and so does every saved detail the card has no field for. */
export function proposerInput(p: Owner['person']): NewProposerInput {
  const base = { mobile: p.mobile.trim() || undefined, email: p.email.trim() || undefined, pan: p.pan.trim().toUpperCase() || undefined };
  if (p.type === 'PERSON') return { ...p.extra, type: 'PERSON', firstName: p.firstName.trim(), lastName: p.lastName.trim() || undefined, ...base };
  const s = p.spoc;
  const spoc = s.firstName.trim() || s.mobile.trim() || s.email.trim() || s.pan.trim()
    ? { ...s.extra, type: 'PERSON' as const, firstName: s.firstName.trim(), lastName: s.lastName.trim() || undefined, mobile: s.mobile.trim() || undefined, email: s.email.trim() || undefined, pan: s.pan.trim().toUpperCase() || undefined }
    : undefined;
  return { ...p.extra, type: 'ORGANISATION', legalName: p.legalName.trim(), ...base, ...(spoc ? { spoc } : {}) };
}

/** Id of a draft item the form holds before the server knows it: `new:<ref>`. */
export const DRAFT_PREFIX = 'new:';
export const draftId = (ref: string) => `${DRAFT_PREFIX}${ref}`;
export const isDraftId = (id?: string) => !!id && id.startsWith(DRAFT_PREFIX);
export const refOf = (id: string) => id.slice(DRAFT_PREFIX.length);

/** True from this many days back a transfer date draws the late warning (the server adds the same warning on save). */
export const LATE_TRANSFER_DAYS = 14;

export function lateTransfer(rcTransferOn: string | undefined, today: string): boolean {
  if (!rcTransferOn) return false;
  const a = Date.parse(`${today}T00:00:00Z`);
  const b = Date.parse(`${rcTransferOn}T00:00:00Z`);
  return Number.isFinite(a) && Number.isFinite(b) && (a - b) / 86_400_000 > LATE_TRANSFER_DAYS;
}

/** Reasons step: the Details card body. */
export function detailsCard(
  version: number | undefined,
  v: { reasonIds: string[]; otherSelected: boolean; otherText: string; remark: string; premiumChange: PremiumChange | '' },
): CardChange {
  return {
    ...(version !== undefined ? { version, card: 'DETAILS' as const } : {}),
    reasonIds: v.reasonIds,
    ...(v.otherSelected ? { otherText: v.otherText.trim() } : {}),
    remark: v.remark.trim(),
    ...(v.premiumChange ? { premiumChange: v.premiumChange } : {}),
  };
}

/** Client checks of the Details card (messages of plan 13). */
export function detailsProblems(v: { reasonIds: string[]; otherSelected: boolean; otherText: string; premiumChange: PremiumChange | '' }, otherMax = 100): Record<string, string> {
  const out: Record<string, string> = {};
  if (!v.reasonIds.length && !v.otherSelected) out.reasonIds = 'Please select at least one reason.';
  if (v.otherSelected && !v.otherText.trim()) out.otherText = 'Please type the reason.';
  else if (v.otherText.trim().length > otherMax) out.otherText = `The reason is at most ${otherMax} characters.`;
  if (!v.premiumChange) out.premiumChange = 'Please select whether the customer pays extra or gets a refund.';
  return out;
}

/** The status card's field messages for a failed decision: the server's field errors, document entries placed on the letter or listed, and the field a bare code belongs to. */
export function decisionFields(p: CardProblem, slots: Pick<DocumentSlot, 'name' | 'reasonDocumentIds'>[] = []): Record<string, string> {
  const out: Record<string, string> = { ...p.fields };
  const docs = documentProblems(p.fields, slots);
  if (docs.letter) out.letter ??= docs.letter;
  const missing = [...Object.values(docs.slots), ...docs.other];
  if (missing.length) out.documents = missing.join(' ');
  else if (p.code === 'DOCUMENT_REQUIRED' && !docs.letter) out.documents = p.message;
  if (p.code === 'ENDORSEMENT_NUMBER_TAKEN') out.endorsementNumber ??= p.message || FRIENDLY.ENDORSEMENT_NUMBER_TAKEN;
  if (p.code === 'EFFECTIVE_DATE_OUTSIDE_PERIOD') out.effectiveOn ??= p.message || FRIENDLY.EFFECTIVE_DATE_OUTSIDE_PERIOD;
  return out;
}
