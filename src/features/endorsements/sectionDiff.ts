import type { FieldValue, FormDefinition, FormSection, FormValues, ItemValues, SectionValues } from '../forms/types';
import { initialValue } from '../forms/values';
import { sameValue, wireValue } from '../policies/correctionValues';
import { draftId, fieldLock, isDraftId, itemLock, newRef, refOf } from './model';
import type { CardChange, EndorsementLine, FormLock } from './types';

/** What the form keeps besides the field values: items the user took out (stored members or nominees, by id). */
export type Removed = Record<string, string[]>;

/** The form's values with the draft's saved lines on top of what the policy holds now, and the items the draft removes. */
export function overlayLines(def: FormDefinition, original: FormValues, lines: EndorsementLine[]): { values: FormValues; removed: Removed } {
  const values = JSON.parse(JSON.stringify(original)) as FormValues;
  const removed: Removed = {};
  for (const l of lines) {
    const code = l.sectionCode;
    const section = def.sections.find((s) => s.code === code);
    if (!code || !section) continue;
    const target = (values[code] ??= section.repeatable ? { values: {}, items: [] } : { values: {} });
    const itemId = l.insuredItemId ?? l.nomineeId;
    if (l.action === 'CHANGE_FIELD' && l.fieldKey) {
      const holder = itemId ? target.items?.find((i) => i.id === itemId) : target;
      if (holder) holder.values[l.fieldKey] = (l.newValue ?? null) as FieldValue;
    } else if (l.action === 'REMOVE_ITEM' && itemId) {
      (removed[code] ??= []).push(itemId);
    } else if (l.action === 'ADD_ITEM' && l.itemRef) {
      const blank = Object.fromEntries(section.fields.map((f) => [f.key, initialValue(f)]));
      (target.items ??= []).push({ id: draftId(l.itemRef), values: { ...blank, ...((l.newValue ?? {}) as Record<string, FieldValue>) } });
    }
  }
  return { values, removed };
}

/**
 * A PAN field whose saved line still holds what the form shows (the masked echo): sent back to keep the line, and shown as
 * changed, even when its mask equals the policy's (a typo fixed in the letters leaves the mask as it was).
 */
export function savedPanEcho(lines: EndorsementLine[], section: FormSection, key: string, itemId: string | undefined, value: FieldValue | undefined): boolean {
  const field = section.fields.find((f) => f.key === key);
  if (field?.validation?.kind !== 'PAN' || typeof value !== 'string' || !value) return false;
  return lines.some((l) => l.action === 'CHANGE_FIELD' && l.sectionCode === section.code && l.fieldKey === key && (l.insuredItemId ?? l.nomineeId ?? undefined) === (itemId ?? undefined) && l.newValue === value);
}

/** The SECTION card body for one section: what differs from the policy, new items and removed ones. A card replaces its section's lines. */
export function sectionBody(
  section: FormSection,
  now: SectionValues | undefined,
  was: SectionValues | undefined,
  removed: ReadonlySet<string>,
  locks: FormLock[] = [],
  lines: EndorsementLine[] = [],
  /** Members this endorsement removes: their nominees go with them, so those nominees are not edited. */
  goneParents: ReadonlySet<string> = new Set(),
): Pick<CardChange, 'sectionCode' | 'values' | 'items' | 'add' | 'remove'> {
  const editable = section.fields.filter((f) => f.editable);
  const diff = (a: Record<string, FieldValue> | undefined, b: Record<string, FieldValue> | undefined, itemId?: string) => {
    const out: Record<string, unknown> = {};
    for (const f of editable) {
      if (fieldLock(locks, section.code, f.key, section.repeatable ? itemId : undefined)) continue;
      if (!sameValue(f, a?.[f.key], b?.[f.key]) || savedPanEcho(lines, section, f.key, section.repeatable ? itemId : undefined, b?.[f.key])) out[f.key] = wireValue(f, b?.[f.key]);
    }
    return out;
  };
  if (!section.repeatable) return { sectionCode: section.code, values: diff(was?.values, now?.values) };
  const items: { id: string; values: Record<string, unknown> }[] = [];
  const add: { ref: string; values: Record<string, unknown> }[] = [];
  const remove: string[] = [];
  const stored = new Map((was?.items ?? []).map((i) => [i.id, i]));
  for (const item of now?.items ?? []) {
    if (isDraftId(item.id)) {
      const values: Record<string, unknown> = {};
      for (const f of editable) {
        const v = wireValue(f, item.values[f.key]);
        if (v !== null && !(f.valueType === 'BOOLEAN' && v === false)) values[f.key] = v;
      }
      add.push({ ref: refOf(item.id as string), values });
    } else if (item.id && itemLock(locks, section.code, item.id)) continue;
    else if (item.id && item.insuredItemId && goneParents.has(item.insuredItemId)) continue;
    else if (item.id && removed.has(item.id)) remove.push(item.id);
    else if (item.id) {
      const values = diff(stored.get(item.id)?.values, item.values, item.id);
      if (Object.keys(values).length) items.push({ id: item.id, values });
    }
  }
  return { sectionCode: section.code, items, add, remove };
}

/** How many things the section's card would change. */
export function changeCount(body: ReturnType<typeof sectionBody>): number {
  return Object.keys(body.values ?? {}).length + (body.items ?? []).reduce((n, i) => n + Object.keys(i.values).length, 0) + (body.add?.length ?? 0) + (body.remove?.length ?? 0);
}

/** Refs already in use: the form's draft items in every section, and the refs of the lines saved on the endorsement. */
export function takenRefs(values: FormValues, lines: Pick<EndorsementLine, 'itemRef'>[]): string[] {
  const refs = lines.map((l) => l.itemRef).filter((r): r is string => !!r);
  for (const section of Object.values(values))
    for (const item of section?.items ?? []) if (isDraftId(item.id)) refs.push(refOf(item.id as string));
  return refs;
}

/** A blank item to add, with a short ref no other added item of the endorsement uses. */
export const newDraftItem = (section: FormSection, taken: string[] = []): ItemValues => ({
  id: draftId(newRef(taken)),
  values: Object.fromEntries(section.fields.map((f) => [f.key, initialValue(f)])),
});
