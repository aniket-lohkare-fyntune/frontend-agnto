import type {
  Claim, ClaimChannel, ClaimChip, ClaimContactAudience, ClaimContactChannel, ClaimCoverConcern, ClaimEventKind,
  ClaimFilters, ClaimLinkKind, ClaimListView, ClaimRoute, ClaimRow, ClaimStatus, ClaimSummary, ClaimUrgency,
} from './types';

/**
 * Labels and small pure rules of the claims screens. No runtime imports, so node tests load it as is. Status names
 * follow the legacy platform's; a draft says "Draft".
 */

export const CLAIM_STATUS: Record<ClaimStatus, string> = {
  INITIATED: 'Intimated',
  DOCUMENTS_PENDING: 'Documents pending',
  SUBMITTED: 'Submitted to insurer',
  UNDER_REVIEW: 'In process',
  QUERY_RAISED: 'Query raised',
  APPROVED: 'Approved',
  PARTIALLY_SETTLED: 'Partly settled',
  SETTLED: 'Settled',
  REJECTED: 'Rejected / repudiated',
  WITHDRAWN: 'Withdrawn',
};

/** On a cashless route an approval is the insurer's authorisation letter (legacy "AL issued"). */
export const CASHLESS_APPROVED = 'Cashless approved (AL issued)';
export function claimStatusName(status: ClaimStatus, route?: ClaimRoute): string {
  return status === 'APPROVED' && route === 'CASHLESS' ? CASHLESS_APPROVED : CLAIM_STATUS[status];
}

/** SETTLED, REJECTED and WITHDRAWN end the queue work (no needs-action, no overdue). */
export const isEnded = (s?: ClaimStatus) => s === 'SETTLED' || s === 'REJECTED' || s === 'WITHDRAWN';

export type Tone = 'neutral' | 'brand' | 'danger' | 'warn' | 'success';

export const STATUS_TONE: Record<ClaimStatus, Tone> = {
  INITIATED: 'neutral',
  DOCUMENTS_PENDING: 'warn',
  SUBMITTED: 'brand',
  UNDER_REVIEW: 'brand',
  QUERY_RAISED: 'warn',
  APPROVED: 'success',
  PARTIALLY_SETTLED: 'success',
  SETTLED: 'success',
  REJECTED: 'danger',
  WITHDRAWN: 'neutral',
};

/** Plain-language state for a message to the customer (WhatsApp, email). */
const STATUS_PHRASE: Record<ClaimStatus, string> = {
  INITIATED: 'recorded with us and intimated',
  DOCUMENTS_PENDING: 'recorded; documents are still pending',
  SUBMITTED: 'recorded as submitted to the insurer',
  UNDER_REVIEW: 'recorded as in process with the insurer',
  QUERY_RAISED: 'recorded with a query raised by the insurer; we are collecting the reply',
  APPROVED: 'recorded as approved by the insurer',
  PARTIALLY_SETTLED: 'recorded as partly settled by the insurer',
  SETTLED: 'recorded as settled by the insurer',
  REJECTED: 'recorded as rejected by the insurer',
  WITHDRAWN: 'recorded as withdrawn',
};

export const ROUTE: Record<ClaimRoute, string> = {
  CASHLESS: 'Cashless',
  REIMBURSEMENT: 'Reimbursement',
  NETWORK: 'Network',
  LIABILITY: 'Liability',
  FIXED_BENEFIT: 'Fixed benefit',
};
export const CHANNEL: Record<ClaimChannel, string> = {
  PHONE: 'Phone',
  EMAIL: 'Email',
  WHATSAPP: 'WhatsApp',
  IN_PERSON: 'In person',
  LETTER: 'Letter',
  OTHER: 'Other',
};
export const URGENCY: Record<ClaimUrgency, string> = { NORMAL: 'Normal', URGENT: 'Urgent' };
export const CONTACT_CHANNEL: Record<ClaimContactChannel, string> = {
  CALL: 'Call',
  EMAIL: 'Email',
  WHATSAPP: 'WhatsApp',
  SMS: 'SMS',
  IN_PERSON: 'In person',
  OTHER: 'Other',
};
export const CONTACT_AUDIENCE: Record<ClaimContactAudience, string> = {
  CUSTOMER: 'Customer',
  INSURER: 'Insurer',
  TPA: 'TPA',
  HOSPITAL: 'Hospital',
  GARAGE: 'Garage',
  OTHER: 'Someone else',
};
export const LINK_KIND: Record<ClaimLinkKind, string> = { SAME_INCIDENT: 'Same incident', DUPLICATE_OF: 'Duplicate of', SUPPLEMENTARY: 'Supplementary claim' };

/** Short badge text and the sentence that explains the flag. Concerns are flags, never blocks. */
export const COVER_CONCERN: Record<ClaimCoverConcern, { label: string; explain: string }> = {
  OUTSIDE_COVER_DATES: { label: 'Outside cover dates', explain: 'The event date falls outside the policy’s cover period. Check the dates with the insurer before relying on cover.' },
  POLICY_CANCELLED_BEFORE_EVENT: { label: 'Cancelled before event', explain: 'The policy was cancelled before the event date.' },
  PRODUCT_UNKNOWN: { label: 'Product unknown', explain: 'The policy is not tied to a catalogue product, so Brocore cannot check what it covers. Verify the cover on the policy document.' },
  COVER_NOT_RECORDED: { label: 'Cover not recorded', explain: 'The policy has no recorded cover for this benefit. Verify it on the policy document.' },
  LATE_REPORT: { label: 'Late report', explain: 'The claim was reported long after the event. Insurers may question the delay.' },
};

/** Benefit names until the catalogue answers (the catalogue's own label wins). */
export const BENEFIT_FALLBACK: Record<string, string> = {
  MOTOR_OWN_DAMAGE: 'Own damage',
  MOTOR_THEFT: 'Theft',
  MOTOR_THIRD_PARTY: 'Third-party liability',
  HOSPITALISATION: 'Hospitalisation',
  HEALTH_CHECKUP: 'Health check-up',
  PA_ACCIDENTAL_DEATH: 'Accidental death',
  PA_PERMANENT_DISABILITY: 'Permanent disability',
  PA_TEMPORARY_DISABILITY: 'Temporary disability',
  CI_DIAGNOSIS: 'Critical illness diagnosis',
  LIFE_DEATH: 'Death claim',
  LIFE_RIDER_BENEFIT: 'Rider benefit',
  LIFE_MATURITY: 'Maturity',
  LIFE_SURVIVAL_BENEFIT: 'Survival benefit',
  LIFE_PREMIUM_WAIVER: 'Premium waiver',
};
export const benefitName = (code?: string, label?: string) => label ?? (code ? BENEFIT_FALLBACK[code] ?? code : undefined);

export const EVENT_KIND: Record<ClaimEventKind, string> = {
  CREATED: 'Draft started',
  INTAKE_COMPLETED: 'Claim recorded',
  UPDATED: 'Intake updated',
  REPORTED_AT_CORRECTED: 'Reported time corrected',
  POLICY_LINKED: 'Policy linked',
  ASSIGNED: 'Assigned',
  UNASSIGNED: 'Unassigned',
  NEXT_ACTION_SET: 'Next action set',
  CONTACT_LOGGED: 'Contact logged',
  LINKED: 'Claims linked',
  UNLINKED: 'Claims unlinked',
  DUPLICATE_DISMISSED: 'Duplicate dismissed',
  DOCUMENT_ADDED: 'Document added',
  DOCUMENT_UPDATED: 'Document updated',
  DOCUMENT_SUPERSEDED: 'Document replaced',
  DOCUMENT_SENSITIVITY_CHANGED: 'Document sensitivity changed',
  INSURER_UPDATE: 'Insurer update',
  QUERY_RAISED: 'Query raised',
  QUERY_RESOLVED: 'Query resolved',
};

/* ---- status ---- */

/** The legacy platform's status names and the status they map to; shown under the status field of the update sheet. */
export const LEGACY_STATUS_HINT = [
  'Intimated = Intimated',
  'Pending = Documents pending',
  'Send to IC = Submitted to insurer',
  'In Process = In process',
  'Query = Query raised',
  `AL issued = ${CASHLESS_APPROVED} (Approved on a cashless claim)`,
  'Approved = Approved',
  'Paid / Settled = Settled or Partly settled',
  'Rejected, Repudiated = Rejected / repudiated',
].join(' · ');

/** The status choices; on a cashless claim Approved reads as the authorisation letter. Query raised is left out: queries are raised in the Queries tab. */
export const statusOptions = (route?: ClaimRoute) =>
  (Object.keys(CLAIM_STATUS) as ClaimStatus[]).filter((v) => v !== 'QUERY_RAISED').map((value) => ({
    value,
    label: value === 'APPROVED' && route === 'CASHLESS' ? CASHLESS_APPROVED : CLAIM_STATUS[value],
  }));

/** The status chip of a step: an insurer update shows the status it reported, a query its own two moments. */
export function eventChip(e: { kind: string; details?: Record<string, unknown> }, route?: ClaimRoute): { label: string; tone: 'neutral' | 'brand' | 'danger' | 'warn' | 'success' } | undefined {
  if (e.kind === 'INSURER_UPDATE') {
    const u = e.details?.insurerUpdate as { status: ClaimStatus } | undefined;
    if (!u) return undefined;
    const label = u.status === 'APPROVED' && route === 'CASHLESS' ? CASHLESS_APPROVED : CLAIM_STATUS[u.status];
    return { label, tone: STATUS_TONE[u.status] };
  }
  if (e.kind === 'QUERY_RAISED') return { label: CLAIM_STATUS.QUERY_RAISED, tone: 'warn' };
  if (e.kind === 'QUERY_RESOLVED') return { label: 'Query resolved', tone: 'success' };
  return undefined;
}

/** The headline badge: "Draft" for an intake not yet recorded, else the status (cashless approvals say so). */
export function statusLabel(c: { intakeState: string; status?: ClaimStatus; route?: ClaimRoute }): string {
  if (c.intakeState === 'DRAFT') return 'Draft';
  return claimStatusName(c.status ?? 'INITIATED', c.route);
}
export function statusTone(c: { intakeState: string; status?: ClaimStatus }): Tone {
  if (c.intakeState === 'DRAFT') return 'neutral';
  return c.status ? STATUS_TONE[c.status] : 'neutral';
}

/* ---- next action ---- */

export type DueState = 'none' | 'overdue' | 'today' | 'later';
const IST = 'Asia/Kolkata';
const dayKey = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: IST });

/** Whether the next action is overdue (past its time), due today (IST day) or later; none without a due time. */
export function dueState(dueAt: string | undefined | null, now: Date = new Date()): DueState {
  if (!dueAt) return 'none';
  const due = new Date(dueAt);
  if (Number.isNaN(due.getTime())) return 'none';
  if (due.getTime() < now.getTime()) return 'overdue';
  return dayKey(due) === dayKey(now) ? 'today' : 'later';
}

const dateIst = new Intl.DateTimeFormat('en-IN', { timeZone: IST, day: 'numeric', month: 'short', year: 'numeric' });
const timeIst = new Intl.DateTimeFormat('en-IN', { timeZone: IST, hour: 'numeric', minute: '2-digit' });
/** "8 Nov 2026, 4:30 pm IST": the zone is always said, whatever the device's. */
export function istDateTime(v?: string | null): string {
  if (!v) return '—';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '—';
  return `${dateIst.format(d)}, ${timeIst.format(d)} IST`;
}

/** "Collect RC copy · due 8 Nov 2026, 4:30 pm IST"; says so when nothing is planned. */
export function nextActionLine(c: { nextAction?: string; nextActionDueAt?: string }): string {
  if (!c.nextAction) return 'No next action set';
  return c.nextActionDueAt ? `${c.nextAction} · due ${istDateTime(c.nextActionDueAt)}` : c.nextAction;
}

/* ---- copyable text (D11) ---- */

/** Plain-language status for the customer, to paste into WhatsApp or email. Internal notes are left out. */
export function statusText(
  c: Pick<Claim, 'reference' | 'status' | 'intakeState' | 'insuredItemName' | 'customerName' | 'policyHint'> & { policySnapshot?: { policyNumber?: string } },
): string {
  const who = c.insuredItemName ?? c.customerName;
  const policy = c.policySnapshot?.policyNumber ?? c.policyHint;
  const head = `Claim ${c.reference}${who ? ` for ${who}` : ''}${policy ? ` under policy ${policy}` : ''}`;
  if (c.intakeState === 'DRAFT') return `${head} has been noted but is not recorded yet.`;
  return `${head} is ${STATUS_PHRASE[c.status ?? 'INITIATED']}.`;
}

/** Where "back" goes: only the screens a claim is opened from, never an arbitrary URL. */
export function backTarget(from?: string | null): { to: string; label: string } {
  const f = from ?? '';
  const under = (p: string) => f === p || f.startsWith(`${p}/`) || f.startsWith(`${p}?`);
  if (under('/policies')) return { to: f, label: 'Policy' };
  if (under('/customers')) return { to: f, label: 'Customer' };
  if (under('/claims')) return { to: f, label: 'Claims' };
  return { to: '/claims', label: 'Claims' };
}

/* ---- queue ---- */

/**
 * Who handles a listed claim. "Unassigned" only where the Unassigned tab would list it: a live claim with no handler.
 * A past record (migrated or entered after the fact) is never waiting for one, so it reads "No handler".
 */
export const handlerLabel = (r: Pick<ClaimRow, 'handlerName' | 'entryMode'>): string =>
  r.handlerName ?? (r.entryMode === 'HISTORICAL' ? 'No handler' : 'Unassigned');

/** Where a handler with nothing in My cases lands instead, in order (Team only when the view is offered). */
export const LANDING_FALLBACKS: ClaimListView[] = ['TEAM', 'UNASSIGNED', 'ALL'];

export const VIEWS: { value: ClaimListView; label: string; count: keyof ClaimSummary }[] = [
  { value: 'MINE', label: 'My cases', count: 'mine' },
  { value: 'UNASSIGNED', label: 'Unassigned', count: 'unassigned' },
  { value: 'TEAM', label: 'Team', count: 'team' },
  { value: 'ALL', label: 'All', count: 'all' },
  { value: 'DRAFTS', label: 'Drafts', count: 'drafts' },
];

export const CHIPS: { value: ClaimChip | undefined; label: string; count?: keyof ClaimSummary; tone?: 'danger' | 'warn' }[] = [
  { value: undefined, label: 'All', count: 'total' },
  { value: 'NEEDS_ACTION', label: 'Needs action', count: 'needsAction', tone: 'warn' },
  { value: 'URGENT', label: 'Urgent', count: 'urgent', tone: 'danger' },
  { value: 'OVERDUE', label: 'Overdue', count: 'overdue', tone: 'danger' },
  { value: 'QUERY_RAISED', label: 'Query raised', count: 'queryRaised', tone: 'warn' },
];

/** The chip options with counts, only while the list has neither search nor filters (so each count is the list's own). */
export function chipOptions(summary: ClaimSummary | undefined, counted: boolean) {
  return CHIPS.map((c) => ({
    value: c.value,
    label: c.label,
    count: counted && summary && c.count ? (summary[c.count] as number) : undefined,
    tone: c.tone,
  }));
}

/** How many of the "More filters" are set (a LOB group and a LOB count once; a date range counts once). */
export function filterCount(f: ClaimFilters): number {
  return [
    f.lobGroup || f.lob,
    f.insurerId,
    f.handlerId,
    f.status?.length,
    f.eventFrom || f.eventTo,
    f.reportedFrom || f.reportedTo,
  ].filter(Boolean).length;
}
/** Counts are the server's for an unsearched, unfiltered list only. */
export const isUnfiltered = (f: ClaimFilters) => !f.q && filterCount(f) === 0;

const LIST = ['lobGroup', 'lob', 'insurerId', 'handlerId', 'eventFrom', 'eventTo', 'reportedFrom', 'reportedTo'] as const;

/** Reads the queue's state from the URL. A bad page is a first page; `view` falls back to `defaultView`. */
export function parseFilters(params: URLSearchParams, defaultView: ClaimListView): ClaimFilters & { view: ClaimListView; page: number } {
  const views = VIEWS.map((v) => v.value) as string[];
  const view = views.includes(params.get('view') ?? '') ? (params.get('view') as ClaimListView) : defaultView;
  const chips = CHIPS.map((c) => c.value).filter(Boolean) as string[];
  const chip = chips.includes(params.get('chip') ?? '') && view !== 'DRAFTS' ? (params.get('chip') as ClaimChip) : undefined;
  const page = Math.max(0, Math.floor(Number(params.get('page'))) || 0);
  const out: ClaimFilters & { view: ClaimListView; page: number } = { view, page, chip };
  for (const key of LIST) {
    const v = params.get(key);
    if (v) (out as unknown as Record<string, unknown>)[key] = v;
  }
  const q = params.get('q');
  if (q) out.q = q;
  const status = params.getAll('status').filter((s) => s in CLAIM_STATUS) as ClaimStatus[];
  if (status.length) out.status = status;
  return out;
}

/** The URL for a state: defaults and blanks are left out so a plain `/claims` stays plain. */
export function filtersToParams(f: ClaimFilters, defaultView: ClaimListView): URLSearchParams {
  const p = new URLSearchParams();
  if (f.view && f.view !== defaultView) p.set('view', f.view);
  if (f.chip) p.set('chip', f.chip);
  if (f.q) p.set('q', f.q);
  for (const key of LIST) {
    const v = f[key];
    if (v) p.set(key, v);
  }
  f.status?.forEach((s) => p.append('status', s));
  if (f.page && f.page > 0) p.set('page', String(Math.floor(f.page)));
  return p;
}

/** Query of `GET /claims`: the same state, with the view always explicit and size fixed. */
export function listQuery(f: ClaimFilters, defaultView: ClaimListView) {
  return {
    view: f.view ?? defaultView,
    // The Query raised chip is the open-query list (same filter as the chip's, but only openQuery orders longest-open first), so it goes as openQuery alone.
    chip: f.view === 'DRAFTS' || f.chip === 'QUERY_RAISED' ? undefined : f.chip,
    openQuery: f.view !== 'DRAFTS' && f.chip === 'QUERY_RAISED' ? true : undefined,
    q: f.q,
    lobGroup: f.lobGroup,
    lob: f.lob,
    insurerId: f.insurerId,
    handlerId: f.handlerId,
    status: f.status,
    eventFrom: f.eventFrom,
    eventTo: f.eventTo,
    reportedFrom: f.reportedFrom,
    reportedTo: f.reportedTo,
    page: f.page ?? 0,
    size: 25,
  };
}

/** The month's figures for the one summary line: received, settled and paid (as the insurer reported them). */
export function monthItems(s: ClaimSummary, money: (v: number) => string) {
  const items: { value: string | number; label: string }[] = [{ value: s.receivedThisMonth, label: 'received' }];
  if (s.settledThisMonth != null) items.push({ value: s.settledThisMonth, label: 'settled' });
  if (s.paidThisMonth != null) items.push({ value: money(s.paidThisMonth), label: 'paid' });
  return items;
}

/** The queue row as a short line: "Private car · Own damage · Cashless". */
export function coverLine(r: Pick<ClaimRow, 'benefitCode' | 'route'> & { lobLabel?: string; benefitLabel?: string }): string {
  return [r.lobLabel, benefitName(r.benefitCode, r.benefitLabel), r.route && ROUTE[r.route]].filter(Boolean).join(' · ');
}

/* ---- claim subject ---- */

/**
 * What a claim's insured item (or, with none, its subject) is called for a LOB group: a motor claim is on a vehicle, a
 * property claim on one of the policy's locations, a group health (GMC) claim on the patient recorded in its details.
 * Some LOBs name theirs: a travel claim is on a traveller, a jeweller's block claim on one of the premises, a marine
 * cargo claim on a consignment and a workmen's compensation claim on the injured worker (both recorded in the details).
 */
export function subjectLabel(group: string | undefined, kind: 'picker' | 'fact' = 'fact', lob?: string): string {
  if (lob === 'TRAVEL') return 'Traveller';
  if (lob === 'JEWELLERS_BLOCK') return 'Premises';
  if (lob === 'MARINE_CARGO') return 'Consignment';
  if (lob === 'WORKMEN_COMPENSATION') return 'Worker';
  if (group === 'MOTOR') return 'Vehicle';
  if (group === 'PROPERTY') return 'Location';
  if (group === 'EMPLOYEE_BENEFITS') return 'Patient';
  return kind === 'picker' ? 'Insured person' : 'Insured';
}

/**
 * Whether a claim names one of the policy's insured items, from the server's benefits (`namesItem`, the
 * claim_benefit_lob.names_item flag the server enforces): the chosen benefit's, else whether any benefit of the LOB
 * does. False for a marine cargo or workmen's compensation claim and a jeweller's block transit loss: the consignment
 * or the injured worker is in the claim's details. True while the benefits are unknown.
 */
export function claimNamesItem(benefit?: { namesItem?: boolean }, benefits?: { namesItem?: boolean }[]): boolean {
  if (benefit) return benefit.namesItem !== false;
  if (benefits?.length) return benefits.some((b) => b.namesItem !== false);
  return true;
}

/**
 * The currency a claim's foreign amounts are in (a travel claim's `claim_currency`), as an ISO code, or undefined
 * when none is recorded. Amounts on the insurer update itself stay in rupees.
 */
export function claimCurrency(details: Record<string, { values?: Record<string, unknown> } | undefined> | null | undefined,
  snapshot?: { coverages?: { currency?: string }[] } | null): string | undefined {
  for (const section of Object.values(details ?? {})) {
    const v = section?.values?.claim_currency;
    const id = v && typeof v === 'object' && !Array.isArray(v) ? (v as { id?: unknown }).id : undefined;
    if (typeof id === 'string' && id) return id;
  }
  // No claim currency recorded (a travel personal accident claim): the policy's sum insured currency.
  return snapshot?.coverages?.find((c) => c.currency)?.currency;
}
