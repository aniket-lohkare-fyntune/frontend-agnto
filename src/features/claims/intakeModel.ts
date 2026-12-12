import type { Claim, ClaimIntakeBody, ClaimChannel, ClaimRoute } from './types';
import type { SectionValues } from '../forms/types';
import type { Lob } from '../../lib/enums';

/** What the intake screen needs to know about the policy, from the live policy or the claim's frozen snapshot. */
export interface PolicyFacts {
  id: string;
  policyNumber: string;
  lob: Lob;
  cancelled: boolean;
  insurerName?: string;
  productName?: string;
  planTypeCode?: string;
  planLabel?: string;
  customerPartyId?: string;
  customerName?: string;
  coverStartsOn?: string;
  coverEndsOn?: string;
  odEndsOn?: string;
  tpEndsOn?: string;
  items: { id: string; label: string }[];
  /** Every cover of the policy (policy-level and on any item). */
  coverageCodes: string[];
  /** The policy-level covers, and each insured item's own: a claim on an item is checked against those two only. */
  policyCoverageCodes: string[];
  itemCoverageCodes: Record<string, string[]>;
  activeTp?: { id: string; policyNumber?: string };
}

/**
 * The covers a claim is checked against, as the server does: on a claimed item, the policy-level covers and that
 * item's own (a burglary at one location is not covered by another location's stock cover); with no item, all.
 */
export function coverageFor(p: Pick<PolicyFacts, 'coverageCodes' | 'policyCoverageCodes' | 'itemCoverageCodes'>, itemId?: string): string[] {
  if (!itemId) return p.coverageCodes;
  return [...new Set([...p.policyCoverageCodes, ...(p.itemCoverageCodes[itemId] ?? [])])];
}

function byItem(covers: { code: string; insuredItemId?: string | null }[]): { policy: string[]; items: Record<string, string[]> } {
  const policy = new Set<string>();
  const items: Record<string, string[]> = {};
  for (const c of covers) {
    if (!c.insuredItemId) policy.add(c.code);
    else if (!(items[c.insuredItemId] ??= []).includes(c.code)) items[c.insuredItemId].push(c.code);
  }
  return { policy: [...policy], items };
}

export function factsFromSnapshot(c: Claim): PolicyFacts | undefined {
  const s = c.policySnapshot;
  if (!s) return undefined;
  return {
    id: s.policyId, policyNumber: s.policyNumber, lob: s.lob, cancelled: s.stage === 'CANCELLED', insurerName: s.insurerName, productName: s.productName,
    planTypeCode: s.planTypeCode, planLabel: s.planTypeCode, customerPartyId: s.customerPartyId, customerName: s.customerName, coverStartsOn: s.coverStartsOn,
    coverEndsOn: s.coverEndsOn, odEndsOn: s.odEndsOn, tpEndsOn: s.tpEndsOn,
    items: s.insuredItems.map((i) => ({ id: i.id, label: i.displayName ?? i.kind })),
    coverageCodes: [...new Set(s.coverages.map((x) => x.code))],
    policyCoverageCodes: byItem(s.coverages).policy,
    itemCoverageCodes: byItem(s.coverages).items,
    activeTp: s.activeTpRecordId ? { id: s.activeTpRecordId } : undefined,
  };
}

interface LivePolicy {
  id: string; lob: Lob; stage: string; insurerName?: string; productName?: string; planTypeCode?: string; planTypeLabel?: string; proposerPartyId: string;
  proposerName?: string; coverStartsOn?: string; coverEndsOn?: string; odCoverEndsOn?: string; tpCoverEndsOn?: string; policy?: { policyNumber: string };
  insured: { id: string; title?: string; registrationNumber?: string; coverages: { code: string }[] }[];
  /** Policy-wide covers (a GMC policy's sum insured), not on any insured item. */
  coverages?: { code: string }[];
  activeTpPolicy?: { id: string; policyNumber?: string };
}
export function factsFromPolicy(p: LivePolicy): PolicyFacts {
  return {
    id: p.id, policyNumber: p.policy?.policyNumber ?? '', lob: p.lob, cancelled: p.stage === 'CANCELLED', insurerName: p.insurerName, productName: p.productName,
    planTypeCode: p.planTypeCode, planLabel: p.planTypeLabel ?? p.planTypeCode, customerPartyId: p.proposerPartyId, customerName: p.proposerName,
    coverStartsOn: p.coverStartsOn, coverEndsOn: p.coverEndsOn, odEndsOn: p.odCoverEndsOn, tpEndsOn: p.tpCoverEndsOn,
    items: p.insured.map((i) => ({ id: i.id, label: [i.title, i.registrationNumber].filter(Boolean).join(' · ') || 'Insured' })),
    coverageCodes: [...new Set([...p.insured.flatMap((i) => i.coverages.map((c) => c.code)), ...(p.coverages ?? []).map((c) => c.code)])],
    policyCoverageCodes: [...new Set((p.coverages ?? []).map((c) => c.code))],
    itemCoverageCodes: Object.fromEntries(p.insured.map((i) => [i.id, [...new Set(i.coverages.map((c) => c.code))]])),
    activeTp: p.activeTpPolicy,
  };
}

export type ReporterKind = 'POLICYHOLDER' | 'OTHER';

export interface IntakeValues {
  lob: Lob | '';
  customer: { id?: string; text?: string } | null;
  policyHint: string;
  insuredItemId: string;
  benefitCode: string;
  route: ClaimRoute | '';
  eventOn: string;
  eventDateUnknown: boolean;
  eventAt: string;
  reportedAt: string;
  channel: ClaimChannel | '';
  urgent: boolean;
  description: string;
  reporterKind: ReporterKind;
  reporterName: string;
  reporterMobile: string;
  reporterRelation: string;
}

const blank = (v: string) => (v.trim() === '' ? null : v.trim());

/**
 * The details a save sends. With the benefit's form at hand they are the form's; without it (still loading, failed, or
 * the benefit has none) the claim's saved details go back untouched so a save can never wipe them.
 */
export function chooseDetails(
  formPayload: Record<string, SectionValues> | undefined,
  saved: Record<string, SectionValues> | undefined | null,
  benefit?: { chosen?: string; saved?: string },
): Record<string, SectionValues> | null {
  // Another benefit than the saved one: the saved details belong to the old benefit and must not ride along.
  if (!formPayload && benefit && benefit.chosen !== benefit.saved) return null;
  return formPayload ?? saved ?? null;
}

/** "The policyholder" needs someone to be the policyholder: the policy's customer, or the one chosen. */
export function reporterProblem(v: Pick<IntakeValues, 'reporterKind' | 'customer'>, hasPolicy: boolean): string | undefined {
  return v.reporterKind === 'POLICYHOLDER' && !hasPolicy && !v.customer?.id ? 'Choose the customer first, or report it as someone else.' : undefined;
}

/** The body of POST /claims and PUT /claims/{id}/intake: every key, null to clear. */
export function buildBody(v: IntakeValues, ctx: { policy?: PolicyFacts; details: Record<string, SectionValues> | null }): ClaimIntakeBody {
  const unknown = v.eventDateUnknown;
  return {
    policyId: ctx.policy?.id ?? null,
    insuredItemId: v.insuredItemId || null,
    customerPartyId: ctx.policy ? null : v.customer?.id ?? null,
    policyHint: ctx.policy ? null : blank(v.policyHint),
    lob: ctx.policy?.lob ?? (v.lob || null),
    benefitCode: v.benefitCode || null,
    route: v.route || null,
    eventOn: unknown ? null : v.eventOn || null,
    eventAt: unknown ? null : v.eventAt || null,
    eventDateUnknown: unknown,
    reportedAt: v.reportedAt || null,
    // Blank: the server records OTHER.
    channel: v.channel || null,
    // The policyholder is sent as the party alone; typed name, mobile and relation belong to "someone else".
    reporterPartyId: v.reporterKind === 'POLICYHOLDER' ? ctx.policy?.customerPartyId ?? v.customer?.id ?? null : null,
    reporterName: v.reporterKind === 'POLICYHOLDER' ? null : blank(v.reporterName),
    reporterMobile: v.reporterKind === 'POLICYHOLDER' ? null : blank(v.reporterMobile),
    reporterRelation: v.reporterKind === 'POLICYHOLDER' ? null : blank(v.reporterRelation),
    urgency: v.urgent ? 'URGENT' : 'NORMAL',
    description: blank(v.description),
    details: ctx.details,
  };
}

/** Server field names of the first screen mapped onto the form's. */
export const FIELD_MAP: Record<string, string> = { customerPartyId: 'customer', reporterPartyId: 'reporterName' };

export function valuesFromClaim(c: Claim | undefined, defaults: IntakeValues): IntakeValues {
  if (!c) return defaults;
  return {
    lob: c.lob ?? '', customer: c.customerPartyId ? { id: c.customerPartyId, text: c.customerName } : null, policyHint: c.policyHint ?? '',
    insuredItemId: c.insuredItemId ?? '', benefitCode: c.benefitCode ?? '', route: c.route ?? '', eventOn: c.eventOn ?? '', eventDateUnknown: c.eventDateUnknown,
    eventAt: c.eventAt ?? '', reportedAt: c.reportedAt ?? defaults.reportedAt, channel: c.channel ?? '', urgent: c.urgency === 'URGENT', description: c.description ?? '',
    reporterKind: c.reporterPartyId ? 'POLICYHOLDER' : 'OTHER', reporterName: c.reporterName ?? '', reporterMobile: c.reporterMobile ?? '', reporterRelation: c.reporterRelation ?? '',
  };
}

/* ---- supplementary claims ---- */

/** The intake route for a claim supplementary to this one: the same policy, insured and benefit, prefilled. */
export function supplementaryRoute(c: Pick<Claim, 'id' | 'reference' | 'policyId' | 'insuredItemId' | 'benefitCode' | 'customerPartyId'>): string {
  const q = new URLSearchParams();
  if (c.policyId) q.set('policyId', c.policyId);
  else if (c.customerPartyId) q.set('customerId', c.customerPartyId);
  if (c.insuredItemId) q.set('insuredItemId', c.insuredItemId);
  if (c.benefitCode) q.set('benefitCode', c.benefitCode);
  q.set('supplementOf', c.id);
  q.set('supplementRef', c.reference);
  return `/claims/new?${q}`;
}

/** What the intake reads from those query params: the prefill for the form, and the claim to link the new one to. */
export function supplementFromParams(p: URLSearchParams): { insuredItemId?: string; benefitCode?: string; of?: { id: string; reference: string } } {
  const id = p.get('supplementOf');
  return {
    insuredItemId: p.get('insuredItemId') ?? undefined,
    benefitCode: p.get('benefitCode') ?? undefined,
    of: id ? { id, reference: p.get('supplementRef') ?? 'the earlier claim' } : undefined,
  };
}

export const supplementaryReason = (reference: string) => `Supplementary to ${reference}`;
