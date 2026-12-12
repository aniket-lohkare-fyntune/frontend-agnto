import type {
  FieldValue,
  FormContext,
  FormAction,
  FormDefinition,
  FormField,
  FormSection,
  FormValues,
  ItemValues,
  ReferenceValue,
  RequiredAction,
  SectionValues,
  VisibleWhen,
  VisibleWhenRule,
} from './types';

/** react-hook-form path of a field: `<section>.values.<key>` or `<section>.items.<i>.values.<key>`. */
export const fieldPath = (section: string, key: string, index?: number) =>
  index === undefined ? `${section}.values.${key}` : `${section}.items.${index}.values.${key}`;

/** Path of the values object a field lives in (the section's, or one item's). */
export const scopePath = (section: string, index?: number) => (index === undefined ? `${section}.values` : `${section}.items.${index}.values`);

/** Where a section-level error (e.g. too few items) is put. */
export const sectionErrorPath = (section: string) => `${section}.root`;

/** The blank a field starts from: '' for typed text and numbers, null for picks, [] for files. */
export function blankValue(f: FormField): FieldValue {
  switch (f.valueType) {
    case 'BOOLEAN':
      return f.uiConfig?.widget === 'radio' ? null : false;
    case 'REFERENCE':
      return isMultiReference(f) ? [] : null;
    case 'FILE':
      return [];
    default:
      return '';
  }
}

/** A multi-select REFERENCE: its value is a list. */
export const isMultiReference = (f: Pick<FormField, 'valueType' | 'uiConfig'>): boolean => f.valueType === 'REFERENCE' && f.uiConfig?.multiple === true;

/** Identity of one reference in a list: `id:<id>`, else `text:<trimmed lower-case text>`. Same rule as the server. */
export function referenceKey(r: ReferenceValue | null | undefined): string {
  if (!r) return '';
  if (r.id) return `id:${r.id}`;
  const text = (r.text ?? '').trim().toLowerCase();
  return text ? `text:${text}` : '';
}

/** Separates the ids of a multi-select value in `compareValue` (as on the server). */
export const LIST_SEPARATOR = '\u001f';

export const initialValue = (f: FormField): FieldValue => f.defaultValue ?? blankValue(f);

export function isBlank(v: unknown): boolean {
  if (v === null || v === undefined || v === '') return true;
  if (Array.isArray(v)) return v.every(isBlank);
  if (typeof v === 'object') {
    const r = v as ReferenceValue;
    return !r.id && !(r.text ?? '').trim();
  }
  return false;
}

/** A value as compared by `visibleWhen`: reference id (else text), "true"/"false", the string itself, '' when blank. */
export function compareValue(v: unknown): string {
  if (isBlank(v)) return '';
  if (typeof v === 'boolean') return String(v);
  if (typeof v === 'string') return v;
  // Each id ends with the separator, so a list never equals a single value (an `in` condition never matches it).
  if (Array.isArray(v)) return [...new Set((v as unknown[]).map(compareValue).filter(Boolean))].map((id) => id + LIST_SEPARATOR).join('');
  const r = v as ReferenceValue;
  return r.id ?? r.text ?? '';
}

/** A multi-select value as people read it: the labels, comma-joined. */
export function referenceLabels(v: unknown): string {
  const list = Array.isArray(v) ? v : v ? [v] : [];
  return list.map((r) => (r && typeof r === 'object' ? ((r as ReferenceValue).text ?? (r as ReferenceValue).id ?? '') : String(r))).filter(Boolean).join(', ');
}

export function newItem(section: FormSection): ItemValues {
  return { values: Object.fromEntries(section.fields.map((f) => [f.key, initialValue(f)])) };
}

/**
 * The fewest items a repeatable section keeps for this action: `minItems` counts only at the actions in `minItemsOn`
 * (motor nominees are needed to submit a proposal, not to book a policy).
 */
export function itemFloor(section: FormSection, action?: FormAction): number {
  const checked: RequiredAction | undefined = action === 'CORRECT' ? 'ISSUE' : action === 'SAVE' ? undefined : action;
  if (action && section.minItemsOn && (!checked || !section.minItemsOn.includes(checked))) return 0;
  return section.minItems ?? 0;
}

/**
 * The most items a repeatable section takes in this form context: `maxItems`, lowered to 1 where a
 * MAX_ONE_ITEM_ON_PLAN rule names the case's plan type (e.g. an Individual health plan has one member).
 */
export function effectiveMaxItems(section: FormSection, context: FormContext = {}): number | undefined {
  const plan = compareValue(context.plan_type);
  if (plan && section.maxOneItemPlanTypes?.includes(plan)) return Math.min(1, section.maxItems ?? 1);
  return section.maxItems;
}

/**
 * Whether card `index` of `count` may be removed. Never below the action's item floor; a nominee card is shown by
 * default, so the last remaining one always stays.
 */
export function canRemoveItem(section: FormSection, action: FormAction | undefined, count: number, _index?: number): boolean {
  if (section.code === 'NOMINEE' && count <= 1) return false;
  return count > itemFloor(section, action);
}

export const SELF_RELATION = 'SELF';
const RELATION_KEY = 'member_relation';
/** Insured member field -> the PROPOSER field it copies when the member is the proposer. */
export const SELF_MEMBER_SOURCES: Record<string, string> = {
  member_first_name: 'proposer_first_name',
  member_middle_name: 'proposer_middle_name',
  member_last_name: 'proposer_last_name',
  member_dob: 'proposer_dob',
  member_gender: 'proposer_gender',
};

/**
 * Proposer values an insured member with relation Self takes, keyed by the member field. Only keys present on both
 * sections and with a non-blank proposer value; empty when the member is not Self or the form has no PROPOSER.
 */
export function selfMemberValues(members: FormSection | undefined, proposer: FormSection | undefined, memberValues: Record<string, unknown> | undefined, proposerValues: Record<string, unknown> | undefined): Record<string, unknown> {
  if (!members || !proposer || compareValue(memberValues?.[RELATION_KEY]) !== SELF_RELATION) return {};
  const out: Record<string, unknown> = {};
  for (const [memberKey, proposerKey] of Object.entries(SELF_MEMBER_SOURCES)) {
    if (!members.fields.some((f) => f.key === memberKey) || !proposer.fields.some((f) => f.key === proposerKey)) continue;
    const value = proposerValues?.[proposerKey];
    if (!isBlank(value)) out[memberKey] = value;
  }
  return out;
}

/**
 * Initial react-hook-form values: every field present (so inputs stay controlled), loaded values over blanks, and
 * repeatable sections padded to their item floor for `action`.
 */
export function emptyValues(def: FormDefinition, loaded: Partial<FormValues> = {}, action?: FormAction): FormValues {
  const out: FormValues = {};
  for (const s of def.sections) {
    const got = loaded[s.code];
    const fill = (vals: Record<string, FieldValue> = {}) =>
      Object.fromEntries(s.fields.map((f) => [f.key, vals[f.key] === undefined || vals[f.key] === null ? initialValue(f) : vals[f.key]]));
    const sv: SectionValues = { values: s.repeatable ? {} : fill(got?.values) };
    if (s.repeatable) {
      const items = (got?.items ?? []).map((it) => ({ ...(it.id ? { id: it.id } : {}), ...(it.partyId ? { partyId: it.partyId } : {}), values: fill(it.values) }));
      while (items.length < itemFloor(s, action)) items.push(newItem(s));
      sv.items = items;
    }
    out[s.code] = sv;
  }
  return out;
}

const getIn = (obj: unknown, path: string): unknown =>
  path.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Record<string, unknown>)[k] : undefined), obj);

/**
 * Resolves `visibleWhen.key`: the same item or section first, then any record-level section, then the context.
 * Returns undefined when the key is found nowhere (then the rule is false unless `in` contains "").
 */
export function lookupKey(def: FormDefinition, values: FormValues, key: string, section?: string, index?: number, context: FormContext = {}): unknown {
  if (section) {
    const scope = getIn(values, scopePath(section, index)) as Record<string, unknown> | undefined;
    if (scope && key in scope) return scope[key];
  }
  for (const s of def.sections) {
    if (s.repeatable) continue;
    if (s.fields.some((f) => f.key === key)) return getIn(values, fieldPath(s.code, key));
  }
  return context[key];
}

/** Uses the current form's business type for conditional requirements, falling back to the case header. */
export function formContextFor(def: FormDefinition, values: FormValues, section: string, index: number | undefined, context: FormContext): FormContext {
  const businessType = compareValue(lookupKey(def, values, 'business_type', section, index, context));
  return businessType ? { ...context, business_type: businessType } : context;
}

/** The conditions of a rule: `visibleWhen` is one condition or a list that must all hold. */
export const conditionsOf = (rule: VisibleWhenRule | undefined): VisibleWhen[] => (!rule ? [] : Array.isArray(rule) ? rule : [rule]);

export function ruleHolds(rule: VisibleWhen | undefined, value: unknown): boolean {
  if (!rule) return true;
  const current = compareValue(value);
  if (rule.has) return current.includes(LIST_SEPARATOR) && current.split(LIST_SEPARATOR).some((id) => rule.has!.includes(id));
  return (rule.in ?? []).includes(current);
}

/** Whether every condition of a rule holds; `lookup` resolves a condition's key. */
function allHold(rule: VisibleWhenRule | undefined, lookup: (key: string) => unknown): boolean {
  return conditionsOf(rule).every((c) => ruleHolds(c, lookup(c.key)));
}

export function sectionVisible(def: FormDefinition, values: FormValues, section: FormSection, context?: FormContext): boolean {
  return allHold(section.visibleWhen, (key) => lookupKey(def, values, key, undefined, undefined, context));
}

export function fieldVisible(def: FormDefinition, values: FormValues, section: FormSection, field: FormField, index?: number, context?: FormContext): boolean {
  if (!sectionVisible(def, values, section, context)) return false;
  return allHold(field.visibleWhen, (key) => lookupKey(def, values, key, section.code, index, context));
}

/** Every key some `visibleWhen` refers to. */
export function referencedKeys(def: FormDefinition): Set<string> {
  const keys = new Set<string>();
  for (const s of def.sections) {
    for (const c of conditionsOf(s.visibleWhen)) keys.add(c.key);
    for (const f of s.fields) for (const c of conditionsOf(f.visibleWhen)) keys.add(c.key);
  }
  return keys;
}

/** Wire form of one value: blanks become null; a switch is always true/false; reference text is trimmed. */
function wireValue(f: FormField, v: FieldValue | undefined): FieldValue {
  if (f.valueType === 'BOOLEAN' && f.uiConfig?.widget !== 'radio') return v === true;
  if (isBlank(v)) return null;
  if (isMultiReference(f)) {
    const seen = new Set<string>();
    const list = (Array.isArray(v) ? (v as ReferenceValue[]) : [v as ReferenceValue])
      .filter((r) => !isBlank(r))
      .map((r): ReferenceValue => (r.id ? { id: r.id, text: r.text } : { text: (r.text ?? '').trim() }))
      .filter((r) => {
        const key = referenceKey(r);
        return !seen.has(key) && !!seen.add(key);
      });
    return list.length ? list : null;
  }
  if (f.valueType === 'REFERENCE') {
    const r = v as ReferenceValue;
    return r.id ? { id: r.id, text: r.text } : { text: (r.text ?? '').trim() };
  }
  if (typeof v === 'string') return v.trim();
  return v ?? null;
}

function wireScope(def: FormDefinition, values: FormValues, s: FormSection, vals: Record<string, FieldValue> | undefined, index: number | undefined, context?: FormContext) {
  return Object.fromEntries(
    s.fields.filter((f) => f.editable).map((f) => [f.key, fieldVisible(def, values, s, f, index, context) ? wireValue(f, vals?.[f.key]) : null]),
  );
}

/**
 * The body for saving one section: `{ values }`, plus `items` for a repeatable section. Every editable field is
 * sent; hidden ones as null so a value the user can no longer see does not linger. Read-only fields are left out.
 */
export function toSectionPayload(def: FormDefinition, values: FormValues, code: string, context?: FormContext): SectionValues {
  const s = def.sections.find((x) => x.code === code);
  if (!s) throw new Error(`Unknown section ${code}`);
  const sv = values[code];
  if (s.repeatable) {
    return {
      values: {},
      items: (sv?.items ?? []).map((it, i) => ({ ...(it.id ? { id: it.id } : {}), ...(it.partyId ? { partyId: it.partyId } : {}), values: wireScope(def, values, s, it.values, i, context) })),
    };
  }
  return { values: wireScope(def, values, s, sv?.values, undefined, context) };
}

/** Every section's payload, keyed by section code (for a one-shot submit such as quick booking). */
export function toFormPayload(def: FormDefinition, values: FormValues, context?: FormContext): Record<string, SectionValues> {
  return Object.fromEntries(def.sections.map((s) => [s.code, toSectionPayload(def, values, s.code, context)]));
}

/**
 * Maps a server error field onto a form path: `<SECTION>.<key>` → `<SECTION>.values.<key>`,
 * `<SECTION>[<i>].<key>` → `<SECTION>.items.<i>.values.<key>`, `<SECTION>` → `<SECTION>.root`.
 * Anything else is returned unchanged.
 */
export function serverFieldToPath(field: string): string {
  const item = /^([A-Z0-9_]+)\[(\d+)\]\.([a-z0-9_]+)$/.exec(field);
  if (item) return fieldPath(item[1], item[3], Number(item[2]));
  const flat = /^([A-Z0-9_]+)\.([a-z0-9_]+)$/.exec(field);
  if (flat) return fieldPath(flat[1], flat[2]);
  if (/^[A-Z0-9_]+(\[\d+\])?$/.test(field)) return sectionErrorPath(field.replace(/\[\d+\]$/, ''));
  return field;
}

/** Card heading from `itemTitleKeys`, else "Member 2". */
export function itemTitle(section: FormSection, item: ItemValues | undefined, i: number): string {
  const parts = (section.itemTitleKeys ?? [])
    .map((k) => {
      const v = item?.values?.[k];
      if (Array.isArray(v)) return referenceLabels(v);
      if (v && typeof v === 'object') return (v as ReferenceValue).text ?? '';
      return typeof v === 'string' ? v.trim() : '';
    })
    .filter(Boolean);
  if (parts.length) return parts.join(' · ');
  const noun = section.itemLabel ?? 'Item';
  return `${noun[0].toUpperCase()}${noun.slice(1)} ${i + 1}`;
}

/** The section whose saved items a form-local option source lists (`options.local`). */
export const LOCAL_SOURCE_SECTIONS: Record<string, string> = { CASE_INSURED_MEMBER: 'INSURED_MEMBER' };

export const COMPUTED_PREMIUM_KEYS = new Set(['net_premium', 'gross_premium']);

const PREMIUM_PRINCIPALS = ['base_premium', 'od_premium', 'tp_premium'];
const PREMIUM_REQUIRED_INPUTS = [...PREMIUM_PRINCIPALS, 'tax_amount'];
const PREMIUM_AMOUNT_KEYS = new Set([
  ...PREMIUM_REQUIRED_INPUTS, 'pa_owner_driver_premium', 'addon_premium', 'terrorism_premium', 'war_srcc_premium', 'loading_amount', 'discount_amount',
]);

type PremiumAmounts = Record<string, bigint | null | undefined>;
export type PremiumTotals = Record<'net_premium' | 'gross_premium', string>;

export function premiumInputKeys(section: FormSection): Set<string> {
  const amounts = section.fields.filter((field) => PREMIUM_AMOUNT_KEYS.has(field.key));
  const conditions = [section.visibleWhen, ...amounts.map((field) => field.visibleWhen)].flatMap(conditionsOf);
  return new Set([...amounts.map((field) => field.key), ...conditions.map((condition) => condition.key)]);
}

function paise(value: unknown): bigint | null {
  const text = typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
  if (!/^-?\d+(\.\d{0,2})?$/.test(text)) return null;
  const [whole, fraction = ''] = text.replace(/^-/, '').split('.');
  const amount = BigInt(whole + fraction.padEnd(2, '0'));
  return text.startsWith('-') ? -amount : amount;
}

/** Missing keys are hidden or absent from this form. A visible, unanswered field is null. */
export function premiumAmounts(def: FormDefinition, section: FormSection, values: FormValues, context: FormContext): PremiumAmounts {
  return Object.fromEntries(section.fields
    .filter((field) => PREMIUM_AMOUNT_KEYS.has(field.key) && fieldVisible(def, values, section, field, undefined, context))
    .map((field) => [field.key, paise(values[section.code]?.values[field.key])]));
}

const rupees = (total: bigint) => {
  const digits = (total < 0n ? -total : total).toString().padStart(3, '0');
  return `${total < 0n ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`;
};

/** Net needs every visible principal; gross also needs GST and is '' until it is filled. */
function calculatedPremium(amounts: PremiumAmounts): PremiumTotals | undefined {
  const principals = PREMIUM_PRINCIPALS.filter((key) => key in amounts);
  if (!principals.length || principals.some((key) => amounts[key] == null)) return;

  const net = Object.entries(amounts).reduce((sum, [key, amount]) => {
    if (key === 'tax_amount' || amount == null) return sum;
    return key === 'discount_amount' ? sum - amount : sum + amount;
  }, 0n);
  const tax = amounts.tax_amount;
  return { net_premium: rupees(net), gross_premium: tax == null ? '' : rupees(net + tax) };
}

/**
 * Base = Net - add-ons - terrorism - war & SRCC - PA owner-driver - loading + discount, for a form with a blank base and no
 * OD/TP split. Returns undefined when it does not apply or the result is not positive.
 */
export function inferredBasePremium(amounts: PremiumAmounts, values: FormValues): string | undefined {
  if (!('base_premium' in amounts) || amounts.base_premium != null || 'od_premium' in amounts || 'tp_premium' in amounts) return;
  const net = paise(values.PREMIUM?.values.net_premium);
  if (net == null) return;
  const part = (key: string) => amounts[key] ?? 0n;
  const base = net - part('addon_premium') - part('terrorism_premium') - part('war_srcc_premium') - part('pa_owner_driver_premium')
    - part('loading_amount') + part('discount_amount');
  return base > 0n ? rupees(base) : undefined;
}

/** The base to fill from the current net, or undefined (also when a base is already there). */
export function inferredBaseFor(def: FormDefinition, values: FormValues, context: FormContext): string | undefined {
  const section = def.sections.find((s) => s.code === 'PREMIUM' && !s.repeatable);
  return section ? inferredBasePremium(premiumAmounts(def, section, values, context), values) : undefined;
}

/**
 * Quote totals stay editable when they are supplied separately from a complete breakdown. With a key, only that
 * total is checked; a gross that cannot be calculated yet (no GST) never matches.
 */
export function premiumTotalsMatch(amounts: PremiumAmounts, values: FormValues, key?: keyof PremiumTotals): boolean {
  const totals = calculatedPremium(amounts);
  if (!totals) return false;
  const keys = (key ? [key] : Object.keys(totals)) as (keyof PremiumTotals)[];
  return keys.every((k) => totals[k] !== '' && paise(values.PREMIUM?.values[k]) === paise(totals[k]));
}

/** Only a change to the applicable inputs can replace the totals. Blank GST is distinct from zero. */
export function premiumTotalsAfterEdit(before: PremiumAmounts, after: PremiumAmounts): Partial<PremiumTotals> | undefined {
  if ([...PREMIUM_AMOUNT_KEYS].every((key) => before[key] === after[key])) return;
  const calculated = calculatedPremium(after);
  const previous = calculatedPremium(before);
  if (calculated) {
    // A gross typed by hand stays unless it was itself the calculation.
    return calculated.gross_premium === '' && !previous?.gross_premium ? { net_premium: calculated.net_premium } : calculated;
  }
  if (PREMIUM_PRINCIPALS.some((key) => before[key] != null && after[key] === null) || previous) {
    return previous?.gross_premium === '' ? { net_premium: '' } : { net_premium: '', gross_premium: '' };
  }
}
