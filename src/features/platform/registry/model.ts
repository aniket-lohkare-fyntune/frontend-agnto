import type { Lob, LobGroup } from '../../../lib/enums';

/** `GET /platform/field-registry/lobs`. */
export interface RegistryLob {
  lob: Lob;
  label: string;
  group: LobGroup;
  fieldCount: number;
  ruleCount: number;
}

export type RegistryAction = 'SAVE' | 'SUBMIT' | 'ISSUE' | 'CORRECT';

export interface RegistryCondition {
  key: string;
  /** Shown while the value of `key` is one of these. */
  in?: string[];
  /** Multi-select fields: shown while the list holds any of these. */
  has?: string[];
}

export interface RegistryRule {
  /** A kind this app does not know yet still arrives; `token` then names it. */
  kind: string;
  token: string;
  action: RegistryAction;
  parameters: Record<string, unknown>;
  errorCode: string;
  requires: boolean;
}

export interface RegistryField {
  key: string;
  label: string;
  valueType: string;
  sectionCode: string;
  sequence: number;
  requiredOn: RegistryAction[];
  captureStage: string;
  minimal: boolean;
  editable: boolean;
  referenceSource?: string;
  inlineOptions?: { value: string; label: string; group?: string }[];
  optionParentKey?: string;
  validation?: Record<string, unknown>;
  visibleWhen: RegistryCondition[];
  defaultValue?: unknown;
  hint?: string;
  placeholder?: string;
  endorsable: boolean;
  correctable: boolean;
  carriedOnRenewal: boolean;
  searchable: boolean;
  reportable: boolean;
  storageKind: string;
  columnBinding?: string;
  textBinding?: string;
  rules: RegistryRule[];
}

export interface RegistrySection {
  code: string;
  label: string;
  description?: string;
  ownerScope: string;
  repeatable: boolean;
  itemKind?: string;
  itemLabel?: string;
  minItems?: number;
  minItemsOn: RegistryAction[];
  maxItems?: number;
  itemTitleKeys: string[];
  visibleWhen: RegistryCondition[];
  fields: RegistryField[];
}

/** `GET /platform/field-registry?lob=`. */
export interface FieldRegistry {
  lob: Lob;
  sections: RegistrySection[];
}

export const ACTIONS: { value: RegistryAction; label: string }[] = [
  { value: 'SAVE', label: 'Save' },
  { value: 'SUBMIT', label: 'Submit' },
  { value: 'ISSUE', label: 'Issue' },
  { value: 'CORRECT', label: 'Correct' },
];
export const ACTION_LABEL: Record<string, string> = Object.fromEntries(ACTIONS.map((a) => [a.value, a.label]));
/** How a rule's action reads: the Issue rules also run when a policy's data is corrected. */
export const RULE_ACTION_LABEL: Record<string, string> = { ...ACTION_LABEL, ISSUE: 'Issue (and corrections)' };

export const VALUE_TYPE_LABEL: Record<string, string> = {
  TEXT: 'Text', INTEGER: 'Whole number', DECIMAL: 'Amount', PERCENT: 'Percent', DATE: 'Date', BOOLEAN: 'Yes / No', REFERENCE: 'Pick from a list', FILE: 'File',
};
export const valueTypeLabel = (t: string) => VALUE_TYPE_LABEL[t] ?? t;

/** "PRIVATE_CAR" -> "Private car". */
export const words = (code: string) => {
  const text = code.replace(/_/g, ' ').toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
};

/** "a", "a or b", "a, b or c". */
export const listText = (items: string[], joiner = 'or') => (items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} ${joiner} ${items[items.length - 1]}`);

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => String(x)) : []);
const codes = (v: unknown) => listText(strings(v).map(words));

/** The label of a field key on this LOB; a key that is not a field (a case context value) is shown as words. */
export type LabelOf = (key: unknown) => string;

export function labelLookup(view: FieldRegistry | undefined): LabelOf {
  const labels = new Map<string, string>();
  view?.sections.forEach((s) => s.fields.forEach((f) => labels.set(f.key, f.label)));
  return (key) => (typeof key === 'string' && key ? (labels.get(key) ?? words(key)) : 'another field');
}

/** A "shown when" condition list in words; all of them must hold. */
export function conditionsText(conditions: RegistryCondition[], labelOf: LabelOf): string {
  return conditions.map((c) => {
    const field = labelOf(c.key);
    if (c.has?.length) return `${field} includes ${listText(c.has.map(words))}`;
    return `${field} is ${listText((c.in ?? []).map(words))}`;
  }).join(' and ');
}

const COMPONENT: Record<string, string> = { OD: 'own damage', TP: 'third-party', POLICY: 'policy' };

/**
 * What a rule enforces, in plain words, from the rule's parameters (the same ones `helpers/FieldRules` reads). A kind this
 * app does not know yet is shown as its token.
 */
export function ruleSentence(rule: Pick<RegistryRule, 'kind' | 'token' | 'parameters'>, labelOf: LabelOf): string {
  const p = rule.parameters ?? {};
  switch (rule.kind) {
    case 'PREVIOUS_POLICY':
      return `Required when the business type is ${codes(p.businessTypes)}.`;
    case 'REQUIRED_UNLESS_BUSINESS_TYPE':
      return `Required unless the business type is ${codes(p.exceptBusinessTypes)}.`;
    case 'REQUIRED_IF_MINOR_NOMINEE':
      return `Required when the nominee is under ${typeof p.adultAge === 'number' ? p.adultAge : 18} years old, by ${labelOf(p.dobKey)}.`;
    case 'REQUIRED_IF_CERTIFICATE_PRODUCT':
      return 'Required when the product issues certificates under a master policy.';
    case 'PLAN_TERM': {
      const term = COMPONENT[String(p.component)] ?? 'policy';
      const shortTerm = typeof p.termKey === 'string' && p.termKey ? ` A short-term plan takes its months from ${labelOf(p.termKey)}.` : '';
      return `Must be the end of the plan's ${term} term counted from ${labelOf(p.startKey)}: that day or the day before.${shortTerm}`;
    }
    case 'DATE_ORDER':
      return `${labelOf(p.laterKey)} must be ${p.allowEqual === true ? 'on or after' : 'after'} ${labelOf(p.earlierKey)}.`;
    case 'CONTINUITY': {
      const previous = labelOf(p.previousEndKey);
      const parts: string[] = [];
      if (p.withinGrace === true) {
        parts.push(`${codes(p.continuousBusinessTypes)} must start after ${previous} and no later than the renewal grace days after it`);
      } else if (strings(p.continuousBusinessTypes).length) {
        parts.push(`${codes(p.continuousBusinessTypes)} must start no later than the day after ${previous}`);
      }
      if (strings(p.gapBusinessTypes).length) parts.push(`${codes(p.gapBusinessTypes)} must start later than the day after ${previous}`);
      return parts.length ? `${parts.join('. ')}.` : `Checked against ${previous}.`;
    }
    case 'NOMINEE_SHARE_TOTAL':
      return `The shares of all items in this section add up to ${p.total ?? 100}%${p.groupKey ? `, counted separately for each ${labelOf(p.groupKey)}` : ''}. Only items where this field is shown count, and the check waits until every share is filled in.`;
    case 'MAX_ONE_ITEM_ON_PLAN':
      return `Only one item allowed in this section on ${codes(p.planTypes)} plans.`;
    case 'MAX_ONE_ITEM':
      return 'Only one item allowed in this section.';
    case 'MAX_ONE_ITEM_WHEN':
      return `Only one item allowed in this section while ${labelOf(p.controlKey)} is ${codes(p.values)}.`;
    case 'PROPOSER_TYPE':
      return `The proposer must be ${strings(p.proposerTypes).length === 1 && strings(p.proposerTypes)[0] === 'ORGANISATION' ? 'an organisation' : listText(strings(p.proposerTypes).map((t) => words(t).toLowerCase()))}.`;
    case 'SUM_TOTAL':
      return `Must equal the sum of ${listText(strings(p.partKeys).map((k) => labelOf(k)), 'and')}.`;
    case 'ACTIVE_TP_COVERS_OD':
      return `Must be on or after ${labelOf(p.coverEndKey)}: the separate third-party policy runs at least as long as the own-damage cover.`;
    case 'GROSS_PREMIUM_TOTAL':
      return `Must equal ${labelOf(p.netKey)} plus ${labelOf(p.taxKey)}, within one rupee.`;
    default:
      return `Rule: ${rule.token || rule.kind}.`;
  }
}

/** A short heading per kind; an unknown kind is headed by its token. */
const KIND_TITLE: Record<string, string> = {
  PREVIOUS_POLICY: 'Required for some business types',
  REQUIRED_UNLESS_BUSINESS_TYPE: 'Required unless new business',
  REQUIRED_IF_MINOR_NOMINEE: 'Required for a minor nominee',
  REQUIRED_IF_CERTIFICATE_PRODUCT: 'Required for certificate products',
  PLAN_TERM: 'End date follows the plan term',
  DATE_ORDER: 'Date order',
  CONTINUITY: 'Cover continuity',
  NOMINEE_SHARE_TOTAL: 'Shares add up',
  MAX_ONE_ITEM_ON_PLAN: 'One item on some plan types',
  MAX_ONE_ITEM: 'One item only',
  MAX_ONE_ITEM_WHEN: 'One item while a setting holds',
  PROPOSER_TYPE: 'Proposer type',
  SUM_TOTAL: 'Total equals its parts',
  ACTIVE_TP_COVERS_OD: 'Third-party policy covers own damage',
  GROSS_PREMIUM_TOTAL: 'Gross premium adds up',
};
export const kindTitle = (kind: string, token?: string) => KIND_TITLE[kind] ?? token ?? kind;

/** One distinct rule: the same kind, parameters and error code on a field, with every action it runs on. */
export interface MergedRule {
  rule: RegistryRule;
  actions: RegistryAction[];
}

const stable = (v: unknown): string => {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${k}:${stable((v as Record<string, unknown>)[k])}`).join(',')}}`;
  return JSON.stringify(v) ?? 'null';
};

/** A field's rules with the same kind, parameters and error code merged into one, its actions in action order. */
export function mergeRules(rules: RegistryRule[]): MergedRule[] {
  const merged = new Map<string, MergedRule>();
  rules.forEach((rule) => {
    const key = `${rule.kind}|${rule.errorCode}|${stable(rule.parameters ?? {})}`;
    const m = merged.get(key) ?? { rule, actions: [] };
    if (!m.actions.includes(rule.action)) m.actions.push(rule.action);
    merged.set(key, m);
  });
  const order = ACTIONS.map((a) => a.value);
  return [...merged.values()].map((m) => ({ ...m, actions: [...m.actions].sort((a, b) => order.indexOf(a) - order.indexOf(b)) }));
}

/** A distinct rule with the field it sits on. */
export interface RuleEntry extends MergedRule {
  field: RegistryField;
}
export interface RuleGroup {
  kind: string;
  title: string;
  token: string;
  entries: RuleEntry[];
}

/** All rules of the LOB grouped by kind (groups in first-seen order), narrowed by action and by a word in the field's label or key. */
export function ruleGroups(view: FieldRegistry, q: string, action: RegistryAction | undefined): RuleGroup[] {
  const needle = q.trim().toLowerCase();
  const groups = new Map<string, RuleGroup>();
  view.sections.forEach((s) => s.fields.forEach((field) => {
    if (needle && !`${field.label} ${field.key}`.toLowerCase().includes(needle)) return;
    mergeRules(field.rules).forEach(({ rule, actions }) => {
      if (action && !actions.includes(action)) return;
      const g = groups.get(rule.kind) ?? { kind: rule.kind, title: kindTitle(rule.kind, rule.token), token: rule.token, entries: [] };
      g.entries.push({ field, rule, actions });
      groups.set(rule.kind, g);
    });
  }));
  return [...groups.values()];
}

/** The actions that have at least one rule in the view, in action order (for the filter chips). */
export function actionsWithRules(view: FieldRegistry): RegistryAction[] {
  const seen = new Set<string>();
  view.sections.forEach((s) => s.fields.forEach((f) => f.rules.forEach((r) => seen.add(r.action))));
  return ACTIONS.map((a) => a.value).filter((a) => seen.has(a));
}

/** Sections with the fields that match a word in label or key; sections without a match are dropped while searching. */
export function fieldSections(view: FieldRegistry, q: string): RegistrySection[] {
  const needle = q.trim().toLowerCase();
  if (!needle) return view.sections;
  return view.sections
    .map((s) => ({ ...s, fields: s.fields.filter((f) => `${f.label} ${f.key}`.toLowerCase().includes(needle)) }))
    .filter((s) => s.fields.length > 0);
}

/** Section facts for its header: item limits, repeatable, shown-when. */
export function sectionFacts(s: RegistrySection, labelOf: LabelOf): string[] {
  const facts: string[] = [];
  if (s.repeatable) {
    const noun = s.itemLabel ? s.itemLabel.toLowerCase() : 'item';
    const on = s.minItemsOn.length ? ` on ${listText(s.minItemsOn.map((a) => ACTION_LABEL[a] ?? a))}` : '';
    if (s.minItems && s.maxItems) facts.push(`${s.minItems} to ${s.maxItems} ${noun}s${on}`);
    else if (s.minItems) facts.push(`At least ${s.minItems} ${noun}${s.minItems === 1 ? '' : 's'}${on}`);
    else if (s.maxItems) facts.push(`Up to ${s.maxItems} ${noun}${s.maxItems === 1 ? '' : 's'}`);
    else facts.push('Repeatable');
  }
  if (s.visibleWhen.length) facts.push(`Shown when ${conditionsText(s.visibleWhen, labelOf)}`);
  return facts;
}

/** Parameters as name and value rows, values in words for lists. */
export function parameterRows(parameters: Record<string, unknown>): { name: string; value: string }[] {
  return Object.entries(parameters ?? {}).map(([name, value]) => ({
    name,
    value: Array.isArray(value) ? value.map(String).join(', ') : typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value),
  }));
}

/** The attributes shown when a field row is opened: label and value pairs, empty ones left out. */
export function fieldDetails(f: RegistryField, labelOf: LabelOf): { name: string; value: string }[] {
  const yes = (b: boolean) => (b ? 'Yes' : 'No');
  const rows: { name: string; value?: string }[] = [
    { name: 'Key', value: f.key },
    { name: 'Captured at', value: words(f.captureStage) },
    { name: 'On quick booking', value: yes(f.minimal) },
    { name: 'Editable', value: yes(f.editable) },
    { name: 'Options from', value: f.referenceSource ? `Reference list ${f.referenceSource}` : f.inlineOptions?.length ? `${f.inlineOptions.length} fixed options` : undefined },
    { name: 'Depends on', value: f.optionParentKey ? labelOf(f.optionParentKey) : undefined },
    { name: 'Shown when', value: f.visibleWhen.length ? conditionsText(f.visibleWhen, labelOf) : undefined },
    { name: 'Check', value: f.validation ? parameterRows(f.validation as Record<string, unknown>).map((r) => `${words(r.name)}: ${r.value}`).join(', ') : undefined },
    { name: 'Default', value: f.defaultValue === undefined || f.defaultValue === null ? undefined : typeof f.defaultValue === 'object' ? JSON.stringify(f.defaultValue) : String(f.defaultValue) },
    { name: 'Hint', value: f.hint },
    { name: 'Placeholder', value: f.placeholder },
    { name: 'Endorsable', value: yes(f.endorsable) },
    { name: 'Correctable', value: yes(f.correctable) },
    { name: 'Carried on renewal', value: yes(f.carriedOnRenewal) },
    { name: 'Searchable', value: yes(f.searchable) },
    { name: 'In reports', value: yes(f.reportable) },
    { name: 'Stored in', value: [words(f.storageKind), f.columnBinding, f.textBinding].filter(Boolean).join(' · ') },
  ];
  return rows.filter((r): r is { name: string; value: string } => !!r.value);
}
