import { displayValue } from '../policies/correctionValues';
import type { FollowUpProfileLine, FollowUpRefusal, FollowUpSibling, FollowUps, ProfileDone, SiblingDrafts } from './types';

/** Lines or policies shown before "Show all". */
export const FOLLOW_UP_CAP = 5;

/** What the caller can act on: profile lines need party:update, other policies need endorsement:raise. */
export function actionable(f: FollowUps | undefined): { profile: FollowUps['profile']; siblings: FollowUps['siblings'] } {
  return { profile: f?.canUpdateProfile ? f.profile : [], siblings: f?.canRaise ? f.siblings : [] };
}

export const hasFollowUps = (f: FollowUps | undefined): boolean => {
  const a = actionable(f);
  return a.profile.length + a.siblings.length > 0;
};

/** The profile lines per customer, in the order the server listed them. */
export function profileGroups(lines: FollowUpProfileLine[]): { partyId: string; partyName?: string; lines: FollowUpProfileLine[] }[] {
  const groups = new Map<string, { partyId: string; partyName?: string; lines: FollowUpProfileLine[] }>();
  for (const l of lines) {
    const g = groups.get(l.partyId) ?? { partyId: l.partyId, partyName: l.partyName, lines: [] };
    g.lines.push(l);
    groups.set(l.partyId, g);
  }
  return [...groups.values()];
}

/** "Address line 2 · Asha" for a line's label. */
export const lineLabel = (l: { fieldLabel?: string; fieldKey?: string; itemTitle?: string }): string =>
  `${l.fieldLabel ?? l.fieldKey ?? 'Value'}${l.itemTitle ? ` · ${l.itemTitle}` : ''}`;

/** "old → new" with the form's blank dash. */
export const changeText = (l: { oldValue?: unknown; newValue?: unknown }): string => `${displayValue(l.oldValue)} → ${displayValue(l.newValue)}`;

export interface FollowUpResult {
  key: string;
  ok: boolean;
  /** The policy number or line the result is about. */
  subject: string;
  text: string;
  /** Created drafts link to the endorsement. */
  endorsementId?: string;
}

const refusalText = (r: FollowUpRefusal) => r.message ?? r.code ?? 'Refused';

/** Per-policy results of "Create drafts": created ones first, then the refused ones with the reason. */
export function draftResults(d: Pick<SiblingDrafts, 'created' | 'refused'>, siblings: Pick<FollowUpSibling, 'policyId' | 'policyNumber'>[] = []): FollowUpResult[] {
  return [
    ...d.created.map((c) => ({ key: c.policyId, ok: true, subject: c.policyNumber ?? 'Policy', text: 'Draft created', endorsementId: c.endorsementId })),
    ...d.refused.map((r, i) => ({ key: r.policyId ?? `r${i}`, ok: false, subject: r.policyNumber ?? siblings.find((s) => s.policyId === r.policyId)?.policyNumber ?? 'Policy', text: refusalText(r) })),
  ];
}

/** Results of "Apply chosen" on the profile: how many were applied, and the lines refused with the reason. */
export function profileResults(d: Pick<ProfileDone, 'applied' | 'refused'>, lines: FollowUpProfileLine[]): FollowUpResult[] {
  const byId = new Map(lines.map((l) => [l.lineId, l]));
  return [
    ...(d.applied.length ? [{ key: 'applied', ok: true, subject: 'Customer profile', text: d.applied.length === 1 ? 'Updated 1 value' : `Updated ${d.applied.length} values` }] : []),
    ...d.refused.map((r, i) => ({ key: r.lineId ?? `r${i}`, ok: false, subject: lineLabel(byId.get(r.lineId ?? '') ?? {}), text: refusalText(r) })),
  ];
}

/** A set with one id flipped. */
export function toggled<T>(set: ReadonlySet<T>, id: T): Set<T> {
  const next = new Set(set);
  if (!next.delete(id)) next.add(id);
  return next;
}

/** Results of one write get keys no earlier result has: the same policy or line can be answered twice. */
export const withSequence = (results: FollowUpResult[], seq: number): FollowUpResult[] => results.map((r) => ({ ...r, key: `${seq}:${r.key}` }));
