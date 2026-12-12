import type { FieldValue, FormDefinition, ReferenceValue, SectionValues } from '../forms/types';
import type { ClaimDocument, ClaimEvent, ClaimInsurerUpdate, ClaimQuery, ClaimStatus } from './types';

/*
 * Pure rules of the insurer update, the queries and the Track timeline. No runtime imports beyond labels, so node
 * tests load it as is. The insurer is the source of truth: every amount is optional, an empty one means "not
 * reported" (never zero), and nothing is computed across them.
 */

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 });

const foreignFmt = new Intl.NumberFormat('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

/**
 * An amount in the claim's own currency (a travel claim's `claim_currency`): "USD 1,250.5"; with no currency (or OTHER)
 * the amount followed by "(claim currency)". Never shown as rupees.
 */
export function foreignAmount(value: number, currency?: string): string {
  const amount = foreignFmt.format(value);
  return currency && /^[A-Z]{3}$/.test(currency) && currency !== 'OTHER' ? `${currency} ${amount}` : `${amount} (claim currency)`;
}

/** An amount as reported; unknown is said so and is never shown as zero. */
export const insurerAmount = (value?: number | null) => (value == null ? 'Not provided' : inr.format(value));

/** "Approved ₹1,00,000 · Settled ₹75,000" for headers; only what was reported. */
export const insurerMoneyLine = (update?: ClaimInsurerUpdate) =>
  update
    ? [
        update.approvedAmount != null ? `Approved ${insurerAmount(update.approvedAmount)}` : undefined,
        update.settledAmount != null ? `Settled ${insurerAmount(update.settledAmount)}` : undefined,
        update.paidAmount != null ? `Paid ${insurerAmount(update.paidAmount)}` : undefined,
      ].filter(Boolean).join(' · ')
    : '';

/* ---- the update sheet ---- */

export interface InsurerUpdateValues {
  /** Empty while the claim is at Query raised: the reporter must choose. */
  status: ClaimStatus | '';
  source: 'INSURER' | 'TPA';
  sourceName: string;
  updatedOn: string;
  insurerClaimNumber: string;
  reference: string;
  registeredOn: string;
  approvedOn: string;
  settledOn: string;
  claimedAmount: string;
  approvedAmount: string;
  settledAmount: string;
  tdsAmount: string;
  deductedAmount: string;
  paidAmount: string;
  note: string;
}

export const AMOUNT_FIELDS = ['claimedAmount', 'approvedAmount', 'settledAmount', 'tdsAmount', 'deductedAmount', 'paidAmount'] as const;
export const DATE_FIELDS = ['registeredOn', 'approvedOn', 'settledOn'] as const;

export const amountProblem = (v?: string) => !v || /^\d{1,13}(\.\d{1,2})?$/.test(v) || 'Enter a non-negative amount with up to two decimal places';

/**
 * Field problems the server would also give (future dates, approved or settled before registered), found first so a
 * sheet can say so beside the field. Keys are the form's field names.
 */
export function dateProblems(v: Pick<InsurerUpdateValues, 'updatedOn' | 'registeredOn' | 'approvedOn' | 'settledOn'>, today: string, previousUpdatedOn?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (v.updatedOn && previousUpdatedOn && v.updatedOn < previousUpdatedOn) out.updatedOn = `Not before ${previousUpdatedOn}`;
  for (const k of ['updatedOn', 'registeredOn', 'approvedOn', 'settledOn'] as const) if (v[k] && v[k] > today) out[k] = 'This date can’t be in the future';
  if (v.registeredOn) {
    if (v.approvedOn && v.approvedOn < v.registeredOn && !out.approvedOn) out.approvedOn = 'Approved can’t be before registered';
    if (v.settledOn && v.settledOn < v.registeredOn && !out.settledOn) out.settledOn = 'Settled can’t be before registered';
  }
  return out;
}

const text = (s: string) => (s.trim() ? s.trim() : undefined);

/** The request body: blanks are left out (so unknown stays unknown); amounts go as decimal strings. */
export function buildInsurerUpdateBody(v: InsurerUpdateValues, version: number, documentIds: string[], extra: { outcome?: Record<string, SectionValues>; setNextActionFromHearing?: boolean } = {}) {
  return {
    ...(extra.outcome ? { outcome: extra.outcome } : {}),
    ...(extra.setNextActionFromHearing ? { setNextActionFromHearing: true } : {}),
    version,
    status: v.status as ClaimStatus,
    source: v.source,
    sourceName: v.sourceName.trim(),
    updatedOn: v.updatedOn,
    insurerClaimNumber: text(v.insurerClaimNumber),
    reference: text(v.reference),
    registeredOn: v.registeredOn || undefined,
    approvedOn: v.approvedOn || undefined,
    settledOn: v.settledOn || undefined,
    claimedAmount: v.claimedAmount || undefined,
    approvedAmount: v.approvedAmount || undefined,
    settledAmount: v.settledAmount || undefined,
    tdsAmount: v.tdsAmount || undefined,
    deductedAmount: v.deductedAmount || undefined,
    paidAmount: v.paidAmount || undefined,
    documentIds: documentIds.length ? documentIds : undefined,
    note: v.note.trim(),
  };
}

/* ---- outcome details (the benefit's OUTCOME registry sections) ---- */

const blankValue = (v: FieldValue | undefined) =>
  v == null || v === '' || (Array.isArray(v) && v.length === 0) || (typeof v === 'object' && !Array.isArray(v) && !(v as ReferenceValue).id && !(v as ReferenceValue).text);

/**
 * The `outcome` of an update from the form's payload: blank values are left out (unknown stays unknown) and a section
 * with nothing left goes too. It replaces the previous outcome whole, so when the form is emptied after an earlier
 * outcome an empty object is sent to clear it; undefined means there is nothing to say.
 */
export function buildOutcome(payload: Record<string, SectionValues> | undefined, hadPrevious = false): Record<string, SectionValues> | undefined {
  const out: Record<string, SectionValues> = {};
  for (const [code, s] of Object.entries(payload ?? {})) {
    // A picked reference goes as its id alone ({ id }); only free text keeps its text.
    const values = Object.fromEntries(Object.entries(s.values ?? {}).filter(([, v]) => !blankValue(v)).map(([k, v]) => [k, v && typeof v === 'object' && !Array.isArray(v) && (v as ReferenceValue).id ? { id: (v as ReferenceValue).id } : v]));
    if (Object.keys(values).length) out[code] = { values };
  }
  return Object.keys(out).length ? out : hadPrevious ? {} : undefined;
}

export const HEARING_KEY = 'next_hearing_on';

/** The next hearing date typed into the outcome form (Motor third party), if any: it offers "Set next action". */
export function hearingDate(values: Record<string, SectionValues> | undefined): string | undefined {
  for (const s of Object.values(values ?? {})) {
    const v = s.values?.[HEARING_KEY];
    if (typeof v === 'string' && v) return v;
  }
  return undefined;
}

export const hearingLabel = (iso: string, fmt: (iso: string) => string) => `Set next action: Hearing on ${fmt(iso)}`;

/** Server errors of `outcome.<SECTION>.<key>` mapped to the form's field names; others pass through unchanged. */
export const outcomeErrorField = (field: string) => (field.startsWith('outcome.') ? field.slice('outcome.'.length) : undefined);

function showValue(f: { valueType: string; options?: { inline?: { value: string; label: string }[] }; uiConfig?: { format?: string; suffix?: string } }, v: FieldValue, fmt: (iso: string) => string, currency?: string): string {
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    const r = v as ReferenceValue;
    return r.text ?? f.options?.inline?.find((o) => o.value === r.id)?.label ?? r.id ?? '';
  }
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (Array.isArray(v)) return (v as { name?: string; text?: string; id?: string }[]).map((x) => x.name ?? x.text ?? x.id ?? '').join(', ');
  const s = String(v);
  if (f.valueType === 'DATE') return fmt(s);
  if (f.valueType === 'DECIMAL' && f.uiConfig?.format === 'money' && s !== '' && !Number.isNaN(Number(s))) return insurerAmount(Number(s));
  if (f.valueType === 'DECIMAL' && f.uiConfig?.format === 'foreign' && s !== '' && !Number.isNaN(Number(s))) return foreignAmount(Number(s), currency);
  if (f.valueType === 'PERCENT') return `${s}%`;
  return f.uiConfig?.suffix ? `${s} ${f.uiConfig.suffix}` : s;
}

const humanise = (k: string) => k.replaceAll('_', ' ').toLowerCase().replace(/^./, (m) => m.toUpperCase());

/**
 * The outcome by section, labelled from the form when it is known (else from the keys), formatted by field type. An
 * amount in the claim's own currency is shown with `currency` (the claim's `claim_currency`, see `claimCurrency`).
 */
export function outcomeGroups(def: FormDefinition | undefined, outcome: Record<string, SectionValues> | undefined, fmt: (iso: string) => string, currency?: string): { code: string; label: string; rows: [string, string][] }[] {
  const groups: { code: string; label: string; rows: [string, string][] }[] = [];
  for (const [code, s] of Object.entries(outcome ?? {})) {
    const section = def?.sections.find((x) => x.code === code);
    const rows: [string, string][] = [];
    const keys = section ? [...section.fields.map((f) => f.key), ...Object.keys(s.values ?? {}).filter((k) => !section.fields.some((f) => f.key === k))] : Object.keys(s.values ?? {});
    for (const key of keys) {
      const v = s.values?.[key];
      if (blankValue(v)) continue;
      const field = section?.fields.find((f) => f.key === key);
      rows.push([field?.label ?? humanise(key), field ? showValue(field, v as FieldValue, fmt, currency) : showValue({ valueType: 'TEXT' }, v as FieldValue, fmt)]);
    }
    if (rows.length) groups.push({ code, label: section?.label ?? humanise(code), rows });
  }
  return groups;
}

/** The sheet's starting values: the last statement, so a new one changes only what moved; the update date is today. */
export function insurerUpdateDefaults(update: ClaimInsurerUpdate | undefined, fallback: { status?: ClaimStatus; sourceName?: string }, today: string): InsurerUpdateValues {
  const s = (n?: number) => (n == null ? '' : String(n));
  return {
    // Query raised can't be reported here (open queries stay open until resolved): the status is left for the user to choose.
    status: ((u) => (u === 'QUERY_RAISED' || fallback.status === 'QUERY_RAISED' ? '' : u))(update?.status ?? fallback.status ?? 'INITIATED'),
    source: update?.source ?? 'INSURER',
    sourceName: update?.sourceName ?? fallback.sourceName ?? '',
    updatedOn: today,
    insurerClaimNumber: update?.insurerClaimNumber ?? '',
    reference: update?.reference ?? '',
    registeredOn: update?.registeredOn ?? '',
    approvedOn: update?.approvedOn ?? '',
    settledOn: update?.settledOn ?? '',
    claimedAmount: s(update?.claimedAmount),
    approvedAmount: s(update?.approvedAmount),
    settledAmount: s(update?.settledAmount),
    tdsAmount: s(update?.tdsAmount),
    deductedAmount: s(update?.deductedAmount),
    paidAmount: s(update?.paidAmount),
    note: '',
  };
}

/** Letters that can be picked for an update or a resolution: current (not replaced) documents, unrestricted. */
export const letterChoices = (docs: ClaimDocument[] | undefined) => (docs ?? []).filter((d) => !d.supersededBy && !d.restricted);

/* ---- queries ---- */

export const openQueriesOf = (queries: ClaimQuery[]) => queries.filter((q) => q.status === 'OPEN');

/** Open ones first (longest open first), then the resolved, newest first; the cap is for a claim with many. */
export function orderQueries(queries: ClaimQuery[]): ClaimQuery[] {
  const open = queries.filter((q) => q.status === 'OPEN').sort((a, b) => (b.daysOpen ?? 0) - (a.daysOpen ?? 0));
  const done = queries.filter((q) => q.status !== 'OPEN').sort((a, b) => (b.resolvedOn ?? b.raisedOn).localeCompare(a.resolvedOn ?? a.raisedOn));
  return [...open, ...done];
}
export const QUERIES_SHOWN = 10;

export const daysOpenText = (days?: number | null) => (days == null ? '' : days === 0 ? 'opened today' : `open ${days} ${days === 1 ? 'day' : 'days'}`);

/** What a query asks for, in words: the document labels and the free text. */
export const askedLine = (q: Pick<ClaimQuery, 'documentsAskedLabels' | 'documentsAsked' | 'askedText'>) =>
  [(q.documentsAskedLabels?.length ? q.documentsAskedLabels : q.documentsAsked ?? []).join(', '), q.askedText].filter(Boolean).join(' · ');

/** A raise needs something asked: a document type or some text. */
export const raiseProblem = (codes: string[], askedText: string) => (codes.length || askedText.trim() ? undefined : 'Choose the documents asked for or write what the insurer asked');

/** Document types for the picker: the suggested ones first (as the server sends them), the rest after. */
export function splitTypes<T extends { suggested?: boolean }>(types: T[]): { suggested: T[]; others: T[] } {
  return { suggested: types.filter((t) => t.suggested), others: types.filter((t) => !t.suggested) };
}

/* ---- the Track timeline ---- */

/** How long after the step before it ("3 days later"); events newest first, so the previous step is the older one. */
export function sincePrevious(at: string, previousAt?: string): string | undefined {
  if (!previousAt) return undefined;
  const ms = new Date(at).getTime() - new Date(previousAt).getTime();
  if (Number.isNaN(ms) || ms < 0) return undefined;
  const min = Math.floor(ms / 60_000);
  if (min < 1) return 'moments later';
  if (min < 60) return `${min} min later`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours} h later`;
  const days = Math.floor(hours / 24);
  return `${days} ${days === 1 ? 'day' : 'days'} later`;
}

/** The statement a step replaced (INSURER_UPDATE events keep it), for the expandable "previous statement". */
export const previousStatement = (e: Pick<ClaimEvent, 'details'>) => e.details?.previousInsurerUpdate as ClaimInsurerUpdate | undefined;
export const statementOf = (e: Pick<ClaimEvent, 'details'>) => e.details?.insurerUpdate as ClaimInsurerUpdate | undefined;

/** The reported figures of a statement as "label: value" lines, only what was reported. */
export function statementLines(u: ClaimInsurerUpdate, fmt: (iso: string) => string, outcomeDef?: FormDefinition, currency?: string): string[] {
  const money = (label: string, v?: number) => (v == null ? undefined : `${label} ${insurerAmount(v)}`);
  const when = (label: string, v?: string) => (v ? `${label} ${fmt(v)}` : undefined);
  return [
    `${u.sourceName} · ${u.source === 'TPA' ? 'TPA' : 'Insurer'} · ${fmt(u.updatedOn)}`,
    u.insurerClaimNumber && `Claim no. ${u.insurerClaimNumber}`,
    u.reference && `Reference ${u.reference}`,
    when('Registered', u.registeredOn), when('Approved', u.approvedOn), when('Settled', u.settledOn),
    money('Claimed', u.claimedAmount), money('Approved', u.approvedAmount), money('Settled', u.settledAmount),
    money('TDS', u.tdsAmount), money('Deducted', u.deductedAmount), money('Paid to date', u.paidAmount),
    ...outcomeGroups(outcomeDef, u.outcome, fmt, currency).flatMap((g) => g.rows.map(([l, v]) => `${l}: ${v}`)),
    u.note,
  ].filter((x): x is string => !!x);
}
