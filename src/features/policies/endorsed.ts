import { moneyText } from '../../lib/format';
import type { FieldValue, FormValues, ItemValues } from '../forms/types';
import type { OriginalItem, PolicyOriginalValues } from './types';

/** Which of the policy's two readings the sheet shows once an endorsement was approved. */
export type Reading = 'current' | 'original';

/** `SECTION`, or `SECTION[itemId]` for a member or nominee: the keys of `originalValues`. */
export const sectionPath = (code: string, itemId?: string) => (itemId ? `${code}[${itemId}]` : code);

/** The original value of a field an endorsement changed; blank originals have `original` undefined. */
export interface OriginalMark {
  original: FieldValue | undefined;
}

/** Whether (and what) the field was before the first endorsement; undefined when no endorsement changed it. */
export function originalMark(ov: PolicyOriginalValues | null | undefined, code: string, itemId: string | undefined, key: string): OriginalMark | undefined {
  if (!ov) return undefined;
  const path = sectionPath(code, itemId);
  const values = ov.values?.[path];
  if (values && key in values) return { original: values[key] ?? undefined };
  if (ov.blankFields?.[path]?.includes(key)) return { original: undefined };
  return undefined;
}

/** Ids of members and nominees that an endorsement added (they did not exist originally). */
export const addedIds = (ov: PolicyOriginalValues | null | undefined): Set<string> => new Set((ov?.addedItems ?? []).map((i) => i.itemId));

/** Members or nominees an endorsement ended in one section, with their original values. */
export const removedIn = (ov: PolicyOriginalValues | null | undefined, code: string): OriginalItem[] => (ov?.removedItems ?? []).filter((i) => i.sectionCode === code);

/**
 * The form's values as they were before the first endorsement: changed fields put back, added members dropped, removed ones
 * appended (last, so the order of the rest is kept).
 */
export function originalFormValues(current: FormValues, ov: PolicyOriginalValues | null | undefined): FormValues {
  if (!ov) return current;
  const out = JSON.parse(JSON.stringify(current)) as FormValues;
  const added = addedIds(ov);
  const put = (holder: { values: Record<string, FieldValue> }, path: string) => {
    for (const [k, v] of Object.entries(ov.values?.[path] ?? {})) holder.values[k] = v ?? null;
    for (const k of ov.blankFields?.[path] ?? []) holder.values[k] = null;
  };
  for (const [code, section] of Object.entries(out)) {
    if (!section) continue;
    put(section, code);
    if (section.items) {
      section.items = section.items.filter((i) => !(i.id && added.has(i.id)));
      for (const item of section.items) if (item.id) put(item, sectionPath(code, item.id));
    }
  }
  for (const r of ov.removedItems ?? []) {
    const section = (out[r.sectionCode] ??= { values: {}, items: [] });
    (section.items ??= []).push({ id: r.itemId, values: { ...(r.values ?? {}) } } as ItemValues);
  }
  return out;
}

/** "Premium: original ₹X · endorsements +₹Y / −₹Z"; undefined when endorsements moved nothing. */
export function premiumLine(gross: number | null | undefined, ep: { extra?: number | null; refund?: number | null } | null | undefined): string | undefined {
  const extra = ep?.extra ?? 0;
  const refund = ep?.refund ?? 0;
  if (!extra && !refund) return undefined;
  const parts = [extra ? `+${moneyText(String(extra))}` : undefined, refund ? `−${moneyText(String(refund))}` : undefined].filter(Boolean).join(' / ');
  return `Premium: original ${gross == null ? '—' : moneyText(String(gross))} · endorsements ${parts}`;
}

/** "Endorsements 3 · 1 open" on a policy list row; undefined when there is nothing to say. */
export function endorsementsBadge(approved?: number, open?: number): string | undefined {
  const a = approved ?? 0;
  const o = open ?? 0;
  if (!a && !o) return undefined;
  return `Endorsements ${a}${o ? ` · ${o} open` : ''}`;
}

/**
 * The approved endorsements of the timeline, oldest first and numbered; the newest carries the Latest tag. Rows are read from
 * the timeline entries (newest first) so no further request is needed.
 */
export function endorsementHistory<T extends { kind: string; occurredAt: string; endorsement?: { endorsementId: string } }>(timeline: T[] | undefined): (T & { ordinal: number; latest: boolean })[] {
  const approved = (timeline ?? []).filter((e) => e.kind === 'ENDORSEMENT' && e.endorsement).slice().sort((a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt));
  return approved.map((e, i) => ({ ...e, ordinal: i + 1, latest: i === approved.length - 1 })).reverse();
}

/** Whether the original values differ from today's anywhere: with nothing to show, the Original | Current toggle stays hidden. */
export function hasDifferences(ov: PolicyOriginalValues | null | undefined): boolean {
  if (!ov) return false;
  return !!(ov.originalProposerPartyId || ov.addedItems?.length || ov.removedItems?.length || Object.values(ov.values ?? {}).some((v) => Object.keys(v).length) || Object.values(ov.blankFields ?? {}).some((v) => v.length));
}
