import type { Lob } from '../../../lib/enums';

/** A reason of the platform master (`GET /platform/endorsement-reasons`). */
export interface PlatformReason {
  id: string;
  lob: Lob;
  name: string;
  helpText?: string | null;
  suggestedSections: string[];
  active: boolean;
  sortOrder: number;
  version: number;
  documents: { id: string; name: string; mandatory: boolean; sortOrder: number }[];
}

/** One "Other" text raised endorsements carry (`GET /platform/endorsement-reasons/other-usage`). */
export interface OtherUsage {
  lob: Lob;
  text: string;
  count: number;
  lastUsed?: string;
  alreadyInMaster: boolean;
}

/** `GET /platform/endorsement-rules?lob=`: what endorsements may change on a LOB. */
export interface EndorsementRules {
  lob: Lob;
  sections: { code: string; label: string; repeatable: boolean; canAdd: boolean; canRemove: boolean }[];
  fields: { sectionCode: string; key: string; label: string; endorsable: boolean; overridden: boolean; definitionEndorsable: boolean }[];
}

export interface DocumentDraft {
  name: string;
  mandatory: boolean;
}

/** The reason form's state. `lobs` has one entry when editing (the LOB never changes). */
export interface ReasonForm {
  lobs: Lob[];
  name: string;
  helpText: string;
  sections: string[];
  documents: DocumentDraft[];
  active: boolean;
  sortOrder: string;
}

export const NAME_MAX = 60;
export const HELP_MAX = 300;
export const DOC_NAME_MAX = 100;
export const MAX_DOCUMENTS = 12;
export const MAX_SECTIONS = 12;
export const MAX_LOBS = 40;

export const blankReason = (lob?: Lob): ReasonForm => ({ lobs: lob ? [lob] : [], name: '', helpText: '', sections: [], documents: [], active: true, sortOrder: '' });

export const reasonForm = (r: PlatformReason): ReasonForm => ({
  lobs: [r.lob],
  name: r.name,
  helpText: r.helpText ?? '',
  sections: [...r.suggestedSections],
  documents: [...r.documents].sort((a, b) => a.sortOrder - b.sortOrder).map((d) => ({ name: d.name, mandatory: d.mandatory })),
  active: r.active,
  sortOrder: String(r.sortOrder),
});

/** "Add as reason": the Other text becomes the name (cut to the name limit) for that LOB, to be reviewed before saving. */
export const prefillFromOther = (u: Pick<OtherUsage, 'lob' | 'text'>): ReasonForm => ({ ...blankReason(u.lob), name: u.text.trim().slice(0, NAME_MAX) });

const sortOf = (text: string): number | undefined => (/^\d+$/.test(text.trim()) ? Number(text.trim()) : undefined);

/** Field problems by field name; empty when the form can be sent. */
export function reasonProblems(f: ReasonForm, mode: 'create' | 'edit'): Record<string, string> {
  const out: Record<string, string> = {};
  if (mode === 'create' && !f.lobs.length) out.lobs = 'Choose at least one line of business.';
  if (f.lobs.length > MAX_LOBS) out.lobs = `Choose at most ${MAX_LOBS} lines at a time.`;
  if (!f.name.trim()) out.name = 'Please enter the reason.';
  else if (f.name.trim().length > NAME_MAX) out.name = `The reason is at most ${NAME_MAX} characters.`;
  if (f.helpText.length > HELP_MAX) out.helpText = `The help text is at most ${HELP_MAX} characters.`;
  if (f.sections.length > MAX_SECTIONS) out.sections = `Choose at most ${MAX_SECTIONS} sections.`;
  if (f.sortOrder.trim() && sortOf(f.sortOrder) === undefined) out.sortOrder = 'The order is a whole number from 0.';
  if (f.documents.length > MAX_DOCUMENTS) out.documents = `At most ${MAX_DOCUMENTS} documents.`;
  const seen = new Set<string>();
  f.documents.forEach((d, i) => {
    const name = d.name.trim();
    if (!name) out[`documents.${i}`] = 'Please name the document.';
    else if (name.length > DOC_NAME_MAX) out[`documents.${i}`] = `The name is at most ${DOC_NAME_MAX} characters.`;
    else if (seen.has(name.toLowerCase())) out[`documents.${i}`] = 'This document is listed twice.';
    seen.add(name.toLowerCase());
  });
  return out;
}

const documents = (f: ReasonForm) => f.documents.map((d) => ({ name: d.name.trim(), mandatory: d.mandatory }));

/** Body of `POST /platform/endorsement-reasons`: one reason per LOB ticked. */
export function createBody(f: ReasonForm) {
  const sortOrder = sortOf(f.sortOrder);
  return {
    lobs: f.lobs,
    name: f.name.trim(),
    ...(f.helpText.trim() ? { helpText: f.helpText.trim() } : {}),
    suggestedSections: f.sections,
    ...(sortOrder !== undefined ? { sortOrder } : {}),
    documents: documents(f),
  };
}

/** Body of `PATCH /platform/endorsement-reasons/{id}`: everything the form holds, with the version read (a blank help text clears it). */
export function updateBody(f: ReasonForm, version: number) {
  const sortOrder = sortOf(f.sortOrder);
  return { version, name: f.name.trim(), helpText: f.helpText.trim(), suggestedSections: f.sections, active: f.active, ...(sortOrder !== undefined ? { sortOrder } : {}), documents: documents(f) };
}

/** Sections every given LOB has (the picker of a multi-LOB create offers only these, so no LOB refuses a section). */
export function commonSections(lists: { code: string; label: string }[][]): { code: string; label: string }[] {
  if (!lists.length) return [];
  return lists[0].filter((s) => lists.every((l) => l.some((x) => x.code === s.code)));
}

/** The sections an endorsement can do something in: a field it may change, or items it may add or remove. */
export function usableSections(rules: Pick<EndorsementRules, 'sections' | 'fields'>): { code: string; label: string }[] {
  return rules.sections
    .filter((s) => s.canAdd || s.canRemove || rules.fields.some((f) => f.sectionCode === s.code && f.endorsable))
    .map((s) => ({ code: s.code, label: s.label }));
}

/** A server refusal as field problems: `suggestedSections` and `name` come back by field name. */
export function serverProblems(fields: { field: string; message: string }[] | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const e of fields ?? []) {
    const key = e.field.replace(/^documents\[(\d+)\].*/, 'documents.$1').replace(/^suggestedSections.*/, 'sections');
    out[key] ??= e.message;
  }
  return out;
}

/** What a reason says in a list line: "2 documents · 1 required", or nothing. */
export function documentsText(docs: { mandatory: boolean }[]): string | undefined {
  if (!docs.length) return undefined;
  const required = docs.filter((d) => d.mandatory).length;
  return `${docs.length} ${docs.length === 1 ? 'document' : 'documents'}${required ? ` · ${required} required` : ''}`;
}

/** Items shown before "Show all". */
export const CAP = 20;
export const capped = <T,>(rows: T[], all: boolean, cap = CAP): T[] => (all ? rows : rows.slice(0, cap));

/** Fields by section, filtered by a word and by endorsable state; sections without a match are dropped. */
export function fieldsBySection(rules: EndorsementRules, q: string, only: 'endorsable' | 'locked' | undefined): { code: string; label: string; fields: EndorsementRules['fields'] }[] {
  const needle = q.trim().toLowerCase();
  return rules.sections
    .map((s) => ({
      code: s.code,
      label: s.label,
      fields: rules.fields.filter((f) => f.sectionCode === s.code && (!needle || `${f.label} ${f.key}`.toLowerCase().includes(needle)) && (only === undefined || (only === 'endorsable' ? f.endorsable : !f.endorsable))),
    }))
    .filter((s) => s.fields.length > 0);
}
