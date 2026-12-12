import { ApiProblem } from '../../lib/api';
import { CASE_STAGE, type CaseStage } from '../../lib/enums';
import { date, moneyText } from '../../lib/format';
import type { FieldValue, FileValue, FormContext, FormDefinition, FormField, FormSection, FormValues, ReferenceValue } from '../forms/types';
import { isFieldRequired } from '../forms/validation';
import { emptyValues, fieldVisible, formContextFor, isBlank, itemTitle, sectionVisible } from '../forms/values';
import type { CaseDetail, CaseSection } from './types';

/** react-hook-form values for a case: every field of the form, the stored values over the blanks. */
export function caseFormValues(def: FormDefinition, sections: Record<string, CaseSection>): FormValues {
  const loaded: Partial<FormValues> = {};
  for (const [code, s] of Object.entries(sections ?? {})) {
    loaded[code] = { values: s.values ?? {}, ...(s.items ? { items: s.items.map((i) => ({ id: i.id, partyId: i.partyId, ...(i.insuredItemId ? { insuredItemId: i.insuredItemId } : {}), values: i.values ?? {} })) } : {}) };
  }
  return emptyValues(def, loaded);
}

/** Whether a visible section still lacks something SUBMIT needs (a required field, or too few items). */
export function sectionIncomplete(def: FormDefinition, values: FormValues, s: FormSection, context: FormContext): boolean {
  if (!sectionVisible(def, values, s, context)) return false;
  const requiredContext = formContextFor(def, values, s.code, undefined, context);
  const missing = (index?: number) => {
    const scope = index === undefined ? values[s.code]?.values : values[s.code]?.items?.[index]?.values;
    return s.fields.some(
      (f) =>
        isFieldRequired(f, 'SUBMIT', s.code, scope, requiredContext) &&
        fieldVisible(def, values, s, f, index, context) &&
        isBlank(scope?.[f.key]),
    );
  };
  if (!s.repeatable) return missing();
  const items = values[s.code]?.items ?? [];
  if ((s.minItemsOn ?? []).includes('SUBMIT') && items.length < (s.minItems ?? 0)) return true;
  return items.some((_, i) => missing(i));
}

/** Codes of the visible sections that still need something before the proposal can be submitted. */
export function incompleteSections(def: FormDefinition, values: FormValues, context: FormContext): string[] {
  return def.sections.filter((s) => sectionIncomplete(def, values, s, context)).map((s) => s.code);
}

/** Visible sections in order. */
export const visibleSections = (def: FormDefinition, values: FormValues, context: FormContext) => def.sections.filter((s) => sectionVisible(def, values, s, context));

/** "Draft · 3 sections left", "Submitted 4 Oct", …; `left` is known only when the case details are loaded. */
export function pendingText(stage: CaseStage, left: number | undefined, at?: string): string {
  const label = CASE_STAGE[stage] ?? stage;
  switch (stage) {
    case 'PROPOSAL_IN_PROGRESS':
      if (left === undefined) return label;
      return left === 0 ? `${label} · ready to submit` : `${label} · ${left} ${left === 1 ? 'section' : 'sections'} left`;
    case 'PROPOSAL_SUBMITTED':
    case 'WITHDRAWN':
    case 'REJECTED':
      return at ? `${label} ${date(at)}` : label;
    default:
      return label;
  }
}

/** How much of a draft is left, from its full details and form. */
export function draftLeft(def: FormDefinition | undefined, detail: CaseDetail | undefined): number | undefined {
  if (!def || !detail) return undefined;
  return incompleteSections(def, caseFormValues(def, detail.sections), detail.context).length;
}

export const stageTone = (stage: CaseStage) =>
  (({ PROPOSAL_IN_PROGRESS: 'warn', PROPOSAL_SUBMITTED: 'brand', UNDER_REVIEW: 'brand', ISSUED: 'success', CANCELLED: 'neutral', REJECTED: 'danger', WITHDRAWN: 'neutral' }) as const)[stage];

/** "HALF_YEARLY" → "Half yearly", for a stored code with no label at hand. */
export const codeLabel = (code?: string) => code && code.charAt(0) + code.slice(1).toLowerCase().replaceAll('_', ' ');

/** A value as the review summary shows it. */
export function displayValue(f: FormField, v: FieldValue | undefined): string | undefined {
  if (f.valueType === 'BOOLEAN') return v === true ? 'Yes' : v === false ? 'No' : undefined;
  if (isBlank(v)) return undefined;
  switch (f.valueType) {
    case 'REFERENCE': {
      if (Array.isArray(v)) return (v as ReferenceValue[]).map((r) => r.text || f.options?.inline?.find((o) => o.value === r.id)?.label || codeLabel(r.id)).filter(Boolean).join(', ');
      // A value set in code may carry only its id: the option's label, else the code made readable, never "SELF".
      const r = v as ReferenceValue;
      return r.text || f.options?.inline?.find((o) => o.value === r.id)?.label || codeLabel(r.id);
    }
    case 'FILE':
      return (v as FileValue[]).map((x) => x.name).join(', ');
    case 'DATE':
      return date(String(v));
    case 'INTEGER':
    case 'DECIMAL': {
      const inline = f.options?.inline?.find((o) => Number(o.value) === Number(v));
      if (inline) return inline.label;
      if (f.uiConfig?.format === 'money') return moneyText(String(v));
      return f.uiConfig?.suffix ? `${v} ${f.uiConfig.suffix}` : String(v);
    }
    case 'PERCENT':
      return `${v}%`;
    default:
      return String(v);
  }
}

/** "Vehicle › Engine number" or "Member 2 › Date of birth" for a server error path such as `INSURED_MEMBER[1].member_dob`. */
export function describeErrorField(def: FormDefinition, values: FormValues, field: string): { section?: FormSection; label: string; index?: number; key?: string } {
  const m = /^([A-Z0-9_]+)(?:\[(\d+)\])?(?:\.([a-z0-9_]+))?$/.exec(field);
  if (!m) return { label: field };
  const section = def.sections.find((s) => s.code === m[1]);
  if (!section) return { label: field };
  const index = m[2] === undefined ? undefined : Number(m[2]);
  const f = m[3] ? section.fields.find((x) => x.key === m[3]) : undefined;
  const parts = [index !== undefined ? itemTitle(section, values[section.code]?.items?.[index], index) : undefined, f?.label ?? (m[3] ? m[3] : undefined)].filter(Boolean);
  return { section, label: parts.join(' › ') || section.label, index, key: m[3] };
}

/**
 * Server error paths such as `INSURED_MEMBER[1]` count the items as they were sent; blank new cards are not sent,
 * so `indexMap[code][i]` (the form index of the i-th item sent) turns them back into form indexes.
 */
export function remapItemErrors(e: unknown, indexMap: Record<string, number[]>): unknown {
  if (!(e instanceof ApiProblem) || !e.errors.length) return e;
  const errors = e.errors.map((p) => ({
    ...p,
    field: p.field.replace(/^([A-Z0-9_]+)\[(\d+)\]/, (all, code: string, i: string) => {
      const formIndex = indexMap[code]?.[Number(i)];
      return formIndex === undefined ? all : `${code}[${formIndex}]`;
    }),
  }));
  return new ApiProblem(e.status, { detail: e.message, code: e.code, errors });
}
